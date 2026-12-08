import { afterEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildMediSlotFake } from './medislotFake.ts';
import { SEED_CODES, SEED_IDS } from './prescriptions.ts';

const CLIENT_ID = 'pharmacie-bellevue';
const CLIENT_SECRET = 'secret-de-test';
const PHARMACIST_RPPS = '10000000001';

let fake: FastifyInstance;

function start() {
  fake = buildMediSlotFake({
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
    now: () => new Date('2026-12-09T09:42:00Z'),
  });
}

afterEach(async () => {
  await fake.close();
});

async function token(scope = 'prescriptions:read prescriptions:dispense', secret = CLIENT_SECRET) {
  return fake.inject({
    method: 'POST',
    url: '/oauth2/token',
    headers: {
      authorization: `Basic ${Buffer.from(`${CLIENT_ID}:${secret}`).toString('base64')}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    payload: new URLSearchParams({ grant_type: 'client_credentials', scope }).toString(),
  });
}

async function bearer(scope?: string): Promise<string> {
  return `Bearer ${(await token(scope)).json().access_token}`;
}

async function lookup(code: string, authorization?: string) {
  return fake.inject({
    method: 'POST',
    url: '/partner/prescriptions/lookup',
    headers: authorization ? { authorization } : {},
    payload: { code },
  });
}

async function dispense(id: string, code: string, idempotencyKey: string, authorization: string) {
  return fake.inject({
    method: 'POST',
    url: `/partner/prescriptions/${id}/dispense`,
    headers: { authorization, 'idempotency-key': idempotencyKey },
    payload: { code, pharmacienRpps: PHARMACIST_RPPS },
  });
}

describe('serveur de jetons', () => {
  it('délivre un jeton au client de la pharmacie', async () => {
    start();

    const response = await token();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ token_type: 'Bearer', expires_in: 300 });
  });

  it('refuse un mauvais secret', async () => {
    start();

    const response = await token(undefined, 'mauvais-secret');

    expect(response.statusCode).toBe(401);
  });
});

describe('recherche', () => {
  it('exige un jeton', async () => {
    start();

    const response = await lookup(SEED_CODES.simple);

    expect(response.statusCode).toBe(401);
    expect(response.json().type).toBe('/erreurs/jeton');
  });

  it('retrouve une ordonnance par son code', async () => {
    start();

    const response = await lookup(SEED_CODES.simple, await bearer());

    expect(response.statusCode).toBe(200);
    expect(response.json().id).toBe(SEED_IDS.simple);
  });

  it('répond 404 pour un code inconnu', async () => {
    start();

    const response = await lookup('ABCDEFGHJKLM', await bearer());

    expect(response.statusCode).toBe(404);
  });

  it('distingue une ordonnance annulée d’une ordonnance expirée', async () => {
    start();
    const authorization = await bearer();

    const cancelled = await lookup(SEED_CODES.cancelled, authorization);
    const expired = await lookup(SEED_CODES.expired, authorization);

    expect(cancelled.statusCode).toBe(410);
    expect(cancelled.json().type).toBe('/erreurs/annulee');
    expect(expired.statusCode).toBe(410);
    expect(expired.json().type).toBe('/erreurs/expiree');
  });
});

describe('délivrance', () => {
  it('exige le droit prescriptions:dispense', async () => {
    start();

    const response = await dispense(SEED_IDS.simple, SEED_CODES.simple, 'cle-1', await bearer('prescriptions:read'));

    expect(response.statusCode).toBe(403);
  });

  it('ne délivre qu’une fois une ordonnance simple', async () => {
    start();
    const authorization = await bearer();

    const first = await dispense(SEED_IDS.simple, SEED_CODES.simple, 'cle-1', authorization);
    const second = await dispense(SEED_IDS.simple, SEED_CODES.simple, 'cle-2', authorization);

    expect(first.statusCode).toBe(200);
    expect(first.json()).toMatchObject({ statut: 'DELIVREE', numero: 1, restantes: 0 });
    expect(second.statusCode).toBe(409);
    expect(second.json().type).toBe('/erreurs/deja-delivree');
  });

  it('rejoue la même réponse pour la même clé d’idempotence, sans seconde délivrance', async () => {
    start();
    const authorization = await bearer();

    const first = await dispense(SEED_IDS.simple, SEED_CODES.simple, 'cle-1', authorization);
    const replay = await dispense(SEED_IDS.simple, SEED_CODES.simple, 'cle-1', authorization);
    const afterReplay = await lookup(SEED_CODES.simple, authorization);

    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual(first.json());
    expect(afterReplay.json().renouvellement.effectuees).toBe(1);
  });

  it('refuse le code d’une autre ordonnance', async () => {
    start();

    const response = await dispense(SEED_IDS.simple, SEED_CODES.renewable, 'cle-1', await bearer());

    expect(response.statusCode).toBe(404);
  });

  it('délivre un renouvellement puis refuse le suivant avant sa date', async () => {
    start();
    const authorization = await bearer();

    const renewal = await dispense(SEED_IDS.renewable, SEED_CODES.renewable, 'cle-1', authorization);
    const tooEarly = await dispense(SEED_IDS.renewable, SEED_CODES.renewable, 'cle-2', authorization);

    expect(renewal.json()).toMatchObject({ statut: 'A_RENOUVELER', numero: 2, restantes: 1, prochaineDes: '2027-01-04' });
    expect(tooEarly.statusCode).toBe(409);
    expect(tooEarly.json()).toMatchObject({ type: '/erreurs/trop-tot', detail: 'Possible à partir du 04/01/2027.' });
  });

  it('refuse de délivrer une ordonnance annulée', async () => {
    start();

    const response = await dispense(SEED_IDS.cancelled, SEED_CODES.cancelled, 'cle-1', await bearer());

    expect(response.statusCode).toBe(410);
    expect(response.json().type).toBe('/erreurs/annulee');
  });
});
