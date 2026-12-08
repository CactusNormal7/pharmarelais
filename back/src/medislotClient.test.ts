import { describe, expect, it, vi } from 'vitest';
import { createMediSlotClient } from './medislotClient.ts';
import { PROBLEMS, ProblemError } from './problems.ts';

const BASE_URL = 'http://medislot.test';
const TOKEN_URL = 'http://medislot.test/oauth2/token';
const CODE = 'K7QM3XWP9TDA';
const PRESCRIPTION_ID = '6f1c2a9e-4b7d-4e2a-9c3f-1d8e5b7a2c40';
const IDEMPOTENCY_KEY = '0b8e4a52-6c1d-4f3a-9e27-5d1c8f0a3b64';
const PRESCRIPTION = { id: PRESCRIPTION_ID, renouvellement: { total: 1, effectuees: 0, prochaineDes: '2026-12-08' } };
const DISPENSE_RESULT = {
  id: PRESCRIPTION_ID,
  statut: 'DELIVREE',
  numero: 1,
  restantes: 0,
  delivreeLe: '2026-12-09T10:42:00+01:00',
};

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

function tokenResponse(accessToken: string, expiresIn = 300): Response {
  return json(200, { access_token: accessToken, token_type: 'Bearer', expires_in: expiresIn });
}

interface FakeMediSlot {
  fetch: typeof fetch;
  tokenRequests: RequestInit[];
  apiRequests: { url: string; init: RequestInit }[];
}

// Simule le serveur de jetons et l'API : chaque appel à l'API consomme la réponse suivante.
function fakeMediSlot(apiResponses: (() => Response | Promise<Response>)[], tokens = ['jeton-1', 'jeton-2']): FakeMediSlot {
  const tokenRequests: RequestInit[] = [];
  const apiRequests: { url: string; init: RequestInit }[] = [];
  const fetchMock = vi.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input);
    if (url === TOKEN_URL) {
      tokenRequests.push(init);
      return tokenResponse(tokens[tokenRequests.length - 1]);
    }
    apiRequests.push({ url, init });
    const next = apiResponses.shift();
    if (!next) {
      throw new Error(`Appel inattendu à ${url}`);
    }
    return next();
  });
  return { fetch: fetchMock as unknown as typeof fetch, tokenRequests, apiRequests };
}

function clientFor(fake: FakeMediSlot, now = () => 0) {
  return createMediSlotClient({
    baseUrl: BASE_URL,
    tokenUrl: TOKEN_URL,
    clientId: 'pharmacie-bellevue',
    clientSecret: 'secret-de-test',
    fetch: fake.fetch,
    now,
  });
}

async function rejectionOf(promise: Promise<unknown>): Promise<ProblemError> {
  const error = await promise.catch((reason: unknown) => reason);
  expect(error).toBeInstanceOf(ProblemError);
  return error as ProblemError;
}

describe('createMediSlotClient', () => {
  it('obtient un jeton client credentials puis recherche par code', async () => {
    const fake = fakeMediSlot([() => json(200, PRESCRIPTION)]);

    await expect(clientFor(fake).lookup(CODE)).resolves.toEqual(PRESCRIPTION);

    const [tokenRequest] = fake.tokenRequests;
    expect(new Headers(tokenRequest.headers).get('Authorization')).toBe(
      `Basic ${Buffer.from('pharmacie-bellevue:secret-de-test').toString('base64')}`,
    );
    const form = new URLSearchParams(String(tokenRequest.body));
    expect(form.get('grant_type')).toBe('client_credentials');
    expect(form.get('scope')).toBe('prescriptions:read prescriptions:dispense');

    const [apiRequest] = fake.apiRequests;
    expect(apiRequest.url).toBe(`${BASE_URL}/partner/prescriptions/lookup`);
    expect(new Headers(apiRequest.init.headers).get('Authorization')).toBe('Bearer jeton-1');
    expect(apiRequest.init.body).toBe(JSON.stringify({ code: CODE }));
  });

  it('réutilise le jeton tant qu’il est valide, puis en demande un nouveau', async () => {
    const clock = { now: 0 };
    const fake = fakeMediSlot([() => json(200, PRESCRIPTION), () => json(200, PRESCRIPTION), () => json(200, PRESCRIPTION)]);
    const client = clientFor(fake, () => clock.now);

    await client.lookup(CODE);
    clock.now = 200_000;
    await client.lookup(CODE);
    clock.now = 400_000;
    await client.lookup(CODE);

    expect(fake.tokenRequests).toHaveLength(2);
    expect(new Headers(fake.apiRequests[2].init.headers).get('Authorization')).toBe('Bearer jeton-2');
  });

  it('redemande un jeton et rejoue une fois quand MediSlot le refuse', async () => {
    const fake = fakeMediSlot([
      () => json(401, { type: '/erreurs/jeton', title: "Jeton d'accès absent ou expiré.", status: 401 }),
      () => json(200, PRESCRIPTION),
    ]);

    await expect(clientFor(fake).lookup(CODE)).resolves.toEqual(PRESCRIPTION);

    expect(fake.tokenRequests).toHaveLength(2);
  });

  it('délivre avec le RPPS du pharmacien et la clé d’idempotence', async () => {
    const fake = fakeMediSlot([() => json(200, DISPENSE_RESULT)]);

    const result = await clientFor(fake).dispense({
      prescriptionId: PRESCRIPTION_ID,
      code: CODE,
      pharmacistRpps: '10000000001',
      idempotencyKey: IDEMPOTENCY_KEY,
    });

    expect(result).toEqual(DISPENSE_RESULT);
    const [apiRequest] = fake.apiRequests;
    expect(apiRequest.url).toBe(`${BASE_URL}/partner/prescriptions/${PRESCRIPTION_ID}/dispense`);
    expect(new Headers(apiRequest.init.headers).get('Idempotency-Key')).toBe(IDEMPOTENCY_KEY);
    expect(apiRequest.init.body).toBe(JSON.stringify({ code: CODE, pharmacienRpps: '10000000001' }));
  });

  it('rejoue une délivrance coupée par le réseau avec la même clé d’idempotence', async () => {
    const fake = fakeMediSlot([
      () => Promise.reject(new TypeError('fetch failed')),
      () => json(200, DISPENSE_RESULT),
    ]);

    await clientFor(fake).dispense({
      prescriptionId: PRESCRIPTION_ID,
      code: CODE,
      pharmacistRpps: '10000000001',
      idempotencyKey: IDEMPOTENCY_KEY,
    });

    const keys = fake.apiRequests.map(({ init }) => new Headers(init.headers).get('Idempotency-Key'));
    expect(keys).toEqual([IDEMPOTENCY_KEY, IDEMPOTENCY_KEY]);
  });

  it('relaie tels quels les refus métier de MediSlot', async () => {
    const cancelled = {
      type: '/erreurs/annulee',
      title: 'Le prescripteur a annulé cette ordonnance.',
      detail: 'Ne délivrez pas. Orientez le patient vers son médecin.',
      status: 410,
    };
    const fake = fakeMediSlot([() => json(410, cancelled)]);

    const error = await rejectionOf(clientFor(fake).lookup(CODE));

    expect(error.problem).toEqual(cancelled);
  });

  it('relaie le délai d’attente d’un 429', async () => {
    const fake = fakeMediSlot([
      () => json(429, PROBLEMS.tooManyAttempts, { 'Retry-After': '30' }),
    ]);

    const error = await rejectionOf(clientFor(fake).lookup(CODE));

    expect(error.retryAfterSeconds).toBe(30);
  });

  it('cache au comptoir les erreurs techniques de MediSlot', async () => {
    const fake = fakeMediSlot([
      () => new Response('<html>Bad Gateway</html>', { status: 502 }),
    ]);

    const error = await rejectionOf(clientFor(fake).lookup(CODE));

    expect(error.problem).toEqual(PROBLEMS.unavailable);
  });

  it('ne relaie pas un refus de droits : c’est une erreur de configuration du back', async () => {
    const fake = fakeMediSlot([
      () => json(403, { type: '/erreurs/scope', title: 'Ce jeton ne permet pas cette opération.', status: 403 }),
    ]);

    const error = await rejectionOf(clientFor(fake).lookup(CODE));

    expect(error.problem).toEqual(PROBLEMS.unavailable);
  });

  it('signale MediSlot indisponible quand le serveur de jetons refuse le secret', async () => {
    const fetchMock = vi.fn(async () => json(401, { error: 'invalid_client' }));
    const client = createMediSlotClient({
      baseUrl: BASE_URL,
      tokenUrl: TOKEN_URL,
      clientId: 'pharmacie-bellevue',
      clientSecret: 'mauvais-secret',
      fetch: fetchMock as unknown as typeof fetch,
    });

    const error = await rejectionOf(client.lookup(CODE));

    expect(error.problem).toEqual(PROBLEMS.unavailable);
  });
});
