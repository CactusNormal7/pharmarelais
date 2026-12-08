import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { loadContractSchemas, PARTNER_CONTRACT_PATH } from '../src/contract.ts';
import { PROBLEMS, type Problem } from '../src/problems.ts';
import { createSeedPrescriptions, type StoredPrescription } from './prescriptions.ts';

// Faux MediSlot pour le développement et les tests : serveur de jetons OAuth 2 et API
// partenaire, avec un état en mémoire. Contrairement à Prism, il se souvient des délivrances,
// ce qui rend testables la double délivrance, le renouvellement trop tôt et l'annulation.

const TOKEN_LIFETIME_SECONDS = 300;
const MILLISECONDS_PER_SECOND = 1000;
const PROBLEM_CONTENT_TYPE = 'application/problem+json';
const READ_SCOPE = 'prescriptions:read';
const DISPENSE_SCOPE = 'prescriptions:dispense';
const ALLOWED_SCOPES = [READ_SCOPE, DISPENSE_SCOPE];

const FAKE_PROBLEMS = {
  invalidToken: { type: '/erreurs/jeton', title: "Jeton d'accès absent ou expiré.", status: 401 },
  missingScope: { type: '/erreurs/scope', title: 'Ce jeton ne permet pas cette opération.', status: 403 },
  expired: { type: '/erreurs/expiree', title: "Cette ordonnance n'est plus valable.", status: 410 },
  cancelled: {
    type: '/erreurs/annulee',
    title: 'Le prescripteur a annulé cette ordonnance.',
    detail: 'Ne délivrez pas. Orientez le patient vers son médecin.',
    status: 410,
  },
} as const satisfies Record<string, Problem>;

export interface MediSlotFakeOptions {
  clientId: string;
  clientSecret: string;
  now?: () => Date;
}

interface IssuedToken {
  scopes: string[];
  expiresAt: number;
}

interface CodeBody {
  code: string;
}

interface DispenseBody extends CodeBody {
  pharmacienRpps: string;
}

interface StoredReply {
  status: number;
  body: unknown;
}

class FakeProblem extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem.title);
    this.problem = problem;
  }
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// Un renouvellement par mois, à la date anniversaire de l'émission (F20 : 2026-12-04 → 2027-01-04).
function addMonths(isoDay: string, months: number): string {
  const [year, month, day] = isoDay.split('-').map(Number);
  return isoDate(new Date(Date.UTC(year, month - 1 + months, day)));
}

function frenchDate(isoDay: string): string {
  const [year, month, day] = isoDay.split('-');
  return `${day}/${month}/${year}`;
}

function sendProblem(reply: FastifyReply, problem: Problem): FastifyReply {
  return reply.code(problem.status).type(PROBLEM_CONTENT_TYPE).send(problem);
}

function parseBasicAuth(header: string | undefined): { id: string; secret: string } | null {
  if (!header?.startsWith('Basic ')) {
    return null;
  }
  const [id, secret] = Buffer.from(header.slice('Basic '.length), 'base64').toString('utf8').split(':');
  return id && secret ? { id, secret } : null;
}

export function buildMediSlotFake({ clientId, clientSecret, now = () => new Date() }: MediSlotFakeOptions): FastifyInstance {
  const app = Fastify({ ajv: { customOptions: { removeAdditional: false, coerceTypes: false } } });
  const prescriptions = createSeedPrescriptions();
  const tokens = new Map<string, IssuedToken>();
  const repliesByIdempotencyKey = new Map<string, StoredReply>();

  for (const schema of loadContractSchemas(PARTNER_CONTRACT_PATH)) {
    app.addSchema(schema);
  }
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_request, body, done) => {
    done(null, Object.fromEntries(new URLSearchParams(String(body))));
  });

  app.setErrorHandler((error: FastifyError | FakeProblem, _request, reply) => {
    if (error instanceof FakeProblem) {
      return sendProblem(reply, error.problem);
    }
    return sendProblem(reply, PROBLEMS.invalid);
  });

  function requireScope(scope: string) {
    return async (request: FastifyRequest) => {
      const header = request.headers.authorization;
      const issued = header?.startsWith('Bearer ') ? tokens.get(header.slice('Bearer '.length)) : undefined;
      if (issued === undefined || now().getTime() >= issued.expiresAt) {
        throw new FakeProblem(FAKE_PROBLEMS.invalidToken);
      }
      if (!issued.scopes.includes(scope)) {
        throw new FakeProblem(FAKE_PROBLEMS.missingScope);
      }
    };
  }

  function ensureDeliverable({ isCancelled, prescription }: StoredPrescription): void {
    if (isCancelled) {
      throw new FakeProblem(FAKE_PROBLEMS.cancelled);
    }
    if (prescription.valableJusquAu < isoDate(now())) {
      throw new FakeProblem(FAKE_PROBLEMS.expired);
    }
  }

  function dispenseOnce(stored: StoredPrescription) {
    ensureDeliverable(stored);
    const renewal = stored.prescription.renouvellement;
    const today = isoDate(now());
    if (renewal.effectuees >= renewal.total) {
      throw new FakeProblem(PROBLEMS.alreadyDispensed);
    }
    if (renewal.effectuees > 0 && today < renewal.prochaineDes) {
      throw new FakeProblem({
        type: '/erreurs/trop-tot',
        title: "Le prochain renouvellement n'est pas encore possible.",
        detail: `Possible à partir du ${frenchDate(renewal.prochaineDes)}.`,
        status: 409,
      });
    }
    renewal.effectuees += 1;
    const remaining = renewal.total - renewal.effectuees;
    if (remaining > 0) {
      renewal.prochaineDes = addMonths(stored.prescription.emiseLe, renewal.effectuees);
    }
    return {
      id: stored.prescription.id,
      statut: remaining > 0 ? 'A_RENOUVELER' : 'DELIVREE',
      numero: renewal.effectuees,
      restantes: remaining,
      delivreeLe: now().toISOString(),
      ...(remaining > 0 ? { prochaineDes: renewal.prochaineDes } : {}),
    };
  }

  app.post<{ Body: Record<string, string> }>('/oauth2/token', async (request, reply) => {
    const client = parseBasicAuth(request.headers.authorization);
    if (client?.id !== clientId || client.secret !== clientSecret) {
      return reply.code(401).send({ error: 'invalid_client' });
    }
    if (request.body.grant_type !== 'client_credentials') {
      return reply.code(400).send({ error: 'unsupported_grant_type' });
    }
    const scopes = (request.body.scope ?? '').split(' ').filter((scope) => ALLOWED_SCOPES.includes(scope));
    const accessToken = randomUUID();
    tokens.set(accessToken, { scopes, expiresAt: now().getTime() + TOKEN_LIFETIME_SECONDS * MILLISECONDS_PER_SECOND });
    return { access_token: accessToken, token_type: 'Bearer', expires_in: TOKEN_LIFETIME_SECONDS, scope: scopes.join(' ') };
  });

  app.post<{ Body: CodeBody }>(
    '/partner/prescriptions/lookup',
    { onRequest: requireScope(READ_SCOPE), schema: { body: { $ref: 'CodeRequest#' } } },
    async (request) => {
      const stored = prescriptions.find(({ code }) => code === request.body.code);
      if (stored === undefined) {
        throw new FakeProblem(PROBLEMS.notFound);
      }
      ensureDeliverable(stored);
      return stored.prescription;
    },
  );

  app.post<{ Body: DispenseBody; Params: { id: string }; Headers: { 'idempotency-key': string } }>(
    '/partner/prescriptions/:id/dispense',
    {
      onRequest: requireScope(DISPENSE_SCOPE),
      schema: {
        body: { $ref: 'DispenseRequest#' },
        headers: { type: 'object', required: ['idempotency-key'], properties: { 'idempotency-key': { type: 'string' } } },
      },
    },
    async (request, reply) => {
      const idempotencyKey = request.headers['idempotency-key'];
      const previous = repliesByIdempotencyKey.get(idempotencyKey);
      if (previous !== undefined) {
        return reply.code(previous.status).send(previous.body);
      }
      const stored = prescriptions.find(({ prescription }) => prescription.id === request.params.id);
      if (stored === undefined || stored.code !== request.body.code) {
        throw new FakeProblem(PROBLEMS.notFound);
      }
      const result = dispenseOnce(stored);
      repliesByIdempotencyKey.set(idempotencyKey, { status: 200, body: result });
      return result;
    },
  );

  return app;
}
