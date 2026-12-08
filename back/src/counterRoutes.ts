import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { AttemptLimiter } from './attemptLimiter.ts';
import type { DispenseJournal } from './journal.ts';
import type { MediSlotClient } from './medislotClient.ts';
import { PROBLEMS, ProblemError } from './problems.ts';
import type { Agent } from './types.ts';
import type { ValidationQueue } from './validationQueue.ts';

const SESSION_COOKIE = 'SESSION';
const NOT_FOUND_STATUS = 404;
const ACCEPTED_STATUS = 202;

export interface CounterDependencies {
  sessions: ReadonlyMap<string, Agent>;
  medislot: MediSlotClient;
  attempts: AttemptLimiter;
  journal: DispenseJournal;
  validations: ValidationQueue;
  newIdempotencyKey: () => string;
  now: () => Date;
}

interface CounterSession {
  id: string;
  agent: Agent;
}

interface CodeBody {
  code: string;
}

interface PrescriptionParams {
  id: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    counterSession: CounterSession | null;
  }
}

const codeBody = { $ref: 'CodeRequest#' };
const prescriptionParams = {
  type: 'object',
  required: ['id'],
  additionalProperties: false,
  properties: { id: { type: 'string', format: 'uuid' } },
};

function sessionOf(request: FastifyRequest): CounterSession {
  if (request.counterSession === null) {
    throw new ProblemError(PROBLEMS.session);
  }
  return request.counterSession;
}

export async function counterRoutes(app: FastifyInstance, deps: CounterDependencies): Promise<void> {
  app.decorateRequest('counterSession', null);

  // La session est vérifiée avant tout le reste : sans elle, aucune requête n'atteint MediSlot.
  app.addHook('onRequest', async (request) => {
    const sessionId = request.cookies[SESSION_COOKIE];
    const agent = sessionId === undefined ? undefined : deps.sessions.get(sessionId);
    if (sessionId === undefined || agent === undefined) {
      throw new ProblemError(PROBLEMS.session);
    }
    request.counterSession = { id: sessionId, agent };
  });

  // Toute action qui reçoit un code compte les codes faux de la session, et refuse
  // d'interroger MediSlot tant que la session est bloquée.
  async function withAttemptLimit<T>(sessionId: string, action: () => Promise<T>): Promise<T> {
    const retryAfterSeconds = deps.attempts.retryAfterSeconds(sessionId);
    if (retryAfterSeconds !== null) {
      throw new ProblemError(PROBLEMS.tooManyAttempts, retryAfterSeconds);
    }
    try {
      return await action();
    } catch (error) {
      if (error instanceof ProblemError && error.problem.status === NOT_FOUND_STATUS) {
        deps.attempts.recordFailure(sessionId);
      }
      throw error;
    }
  }

  app.get('/moi', { schema: { response: { 200: { $ref: 'Moi#' } } } }, async (request) => sessionOf(request).agent);

  app.post<{ Body: CodeBody }>(
    '/recherche',
    { schema: { body: codeBody, response: { 200: { $ref: 'OrdonnanceComptoir#' } } } },
    async (request) => {
      const { id: sessionId } = sessionOf(request);
      return withAttemptLimit(sessionId, () => deps.medislot.lookup(request.body.code));
    },
  );

  app.post<{ Body: CodeBody; Params: PrescriptionParams }>(
    '/ordonnances/:id/delivrance',
    { schema: { params: prescriptionParams, body: codeBody, response: { 200: { $ref: 'Delivrance#' } } } },
    async (request) => {
      const { id: sessionId, agent } = sessionOf(request);
      if (agent.role !== 'PHARMACIEN' || agent.rpps === null) {
        throw new ProblemError(PROBLEMS.role);
      }
      const pharmacistRpps = agent.rpps;
      const prescriptionId = request.params.id;
      const result = await withAttemptLimit(sessionId, () =>
        deps.medislot.dispense({
          prescriptionId,
          code: request.body.code,
          pharmacistRpps,
          idempotencyKey: deps.newIdempotencyKey(),
        }),
      );
      deps.journal.record({
        prescriptionId,
        numero: result.numero,
        pharmacistRpps,
        pharmacy: agent.pharmacie,
        dispensedAt: result.delivreeLe,
      });
      deps.validations.resolve(prescriptionId);
      request.log.info({ prescriptionId, numero: result.numero, pharmacistRpps }, 'délivrance enregistrée');
      return result;
    },
  );

  app.post<{ Body: CodeBody; Params: PrescriptionParams }>(
    '/ordonnances/:id/demande-validation',
    { schema: { params: prescriptionParams, body: codeBody } },
    async (request, reply) => {
      const { id: sessionId, agent } = sessionOf(request);
      const prescriptionId = request.params.id;
      const prescription = await withAttemptLimit(sessionId, async () => {
        const found = await deps.medislot.lookup(request.body.code);
        if (found.id !== prescriptionId) {
          throw new ProblemError(PROBLEMS.notFound);
        }
        return found;
      });
      const { total, effectuees } = prescription.renouvellement;
      if (effectuees >= total) {
        throw new ProblemError(PROBLEMS.alreadyDispensed);
      }
      deps.validations.request({
        prescriptionId,
        requestedBy: agent.nom,
        pharmacy: agent.pharmacie,
        requestedAt: deps.now().toISOString(),
      });
      return reply.code(ACCEPTED_STATUS).send();
    },
  );
}
