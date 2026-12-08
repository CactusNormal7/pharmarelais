import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from './app.ts';
import { createAttemptLimiter } from './attemptLimiter.ts';
import { createDispenseJournal } from './journal.ts';
import type { MediSlotClient } from './medislotClient.ts';
import { PROBLEMS, ProblemError } from './problems.ts';
import type { Agent } from './types.ts';
import { createValidationQueue } from './validationQueue.ts';

const CODE = 'K7QM3XWP9TDA';
const PRESCRIPTION_ID = '6f1c2a9e-4b7d-4e2a-9c3f-1d8e5b7a2c40';
const IDEMPOTENCY_KEY = '0b8e4a52-6c1d-4f3a-9e27-5d1c8f0a3b64';
const PHARMACIST_COOKIE = 'SESSION=essai';
const PREPARER_COOKIE = 'SESSION=essai-preparateur';

const SESSIONS = new Map<string, Agent>([
  ['essai', { nom: 'Nadia Benali', role: 'PHARMACIEN', pharmacie: 'Pharmacie Bellevue', rpps: '10000000001' }],
  ['essai-preparateur', { nom: 'Léo Garcia', role: 'PREPARATEUR', pharmacie: 'Pharmacie Bellevue', rpps: null }],
]);

// MediSlot renvoie ici plus que le contrat du comptoir n'en autorise : le back doit filtrer.
const PRESCRIPTION_FROM_MEDISLOT = {
  id: PRESCRIPTION_ID,
  patient: { nom: 'Leroy', prenom: 'Camille', dateNaissance: '1991-03-14', telephone: '0600000000' },
  prescripteur: { nom: 'Dr Julien Roche', specialite: 'cardiologue', rpps: '10000000000' },
  emiseLe: '2026-12-08',
  valableJusquAu: '2027-03-08',
  lignes: [{ medicament: 'Bisoprolol 2,5 mg', posologie: '1 comprimé le matin', duree: '30 jours' }],
  renouvellement: { total: 1, effectuees: 0, prochaineDes: '2026-12-08' },
  motif: "Douleurs thoraciques à l'effort",
};

const DISPENSE_RESULT = {
  id: PRESCRIPTION_ID,
  statut: 'DELIVREE' as const,
  numero: 1,
  restantes: 0,
  delivreeLe: '2026-12-09T10:42:00+01:00',
};

const CANCELLED = {
  type: '/erreurs/annulee',
  title: 'Le prescripteur a annulé cette ordonnance.',
  detail: 'Ne délivrez pas. Orientez le patient vers son médecin.',
  status: 410,
};

function medislotDouble(overrides: Partial<MediSlotClient> = {}) {
  return {
    lookup: vi.fn<MediSlotClient['lookup']>(async () => structuredClone(PRESCRIPTION_FROM_MEDISLOT)),
    dispense: vi.fn<MediSlotClient['dispense']>(async () => DISPENSE_RESULT),
    ...overrides,
  };
}

let app: FastifyInstance;

function start(medislot = medislotDouble()) {
  const journal = createDispenseJournal();
  const validations = createValidationQueue();
  app = buildApp({
    sessions: SESSIONS,
    medislot,
    attempts: createAttemptLimiter({ maxFailures: 3, windowSeconds: 600, blockSeconds: 60 }),
    journal,
    validations,
    newIdempotencyKey: () => IDEMPOTENCY_KEY,
    now: () => new Date('2026-12-09T09:42:00Z'),
  });
  return { medislot, journal, validations };
}

function post(url: string, body: unknown, cookie = PHARMACIST_COOKIE) {
  return app.inject({ method: 'POST', url, headers: { cookie }, payload: body as Record<string, unknown> });
}

const search = (body: unknown = { code: CODE }, cookie?: string) => post('/api/comptoir/recherche', body, cookie);
const dispense = (cookie?: string, id = PRESCRIPTION_ID) =>
  post(`/api/comptoir/ordonnances/${id}/delivrance`, { code: CODE }, cookie);
const requestValidation = (cookie = PREPARER_COOKIE) =>
  post(`/api/comptoir/ordonnances/${PRESCRIPTION_ID}/demande-validation`, { code: CODE }, cookie);

afterEach(async () => {
  await app.close();
});

describe('session', () => {
  it('refuse une requête sans cookie de session', async () => {
    start();

    const response = await app.inject({ method: 'GET', url: '/api/comptoir/moi' });

    expect(response.statusCode).toBe(401);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toEqual(PROBLEMS.session);
  });

  it('refuse une session inconnue', async () => {
    start();

    const response = await search({ code: CODE }, 'SESSION=inventee');

    expect(response.statusCode).toBe(401);
  });

  it('donne la personne connectée sans son RPPS', async () => {
    start();

    const response = await app.inject({ method: 'GET', url: '/api/comptoir/moi', headers: { cookie: PREPARER_COOKIE } });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ nom: 'Léo Garcia', role: 'PREPARATEUR', pharmacie: 'Pharmacie Bellevue' });
  });
});

describe('recherche', () => {
  it('renvoie seulement les champs du contrat, même si MediSlot en donne plus', async () => {
    const { medislot } = start();

    const response = await search();

    expect(response.statusCode).toBe(200);
    expect(medislot.lookup).toHaveBeenCalledWith(CODE);
    expect(response.body).not.toContain('telephone');
    expect(response.body).not.toContain('motif');
    expect(response.json().patient).toEqual({ nom: 'Leroy', prenom: 'Camille', dateNaissance: '1991-03-14' });
  });

  it('refuse un champ en trop, sans appeler MediSlot', async () => {
    const { medislot } = start();

    const response = await search({ code: CODE, status: 'DELIVREE' });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual(PROBLEMS.invalid);
    expect(medislot.lookup).not.toHaveBeenCalled();
  });

  it('refuse un code devinable', async () => {
    start();

    const response = await search({ code: '4821' });

    expect(response.statusCode).toBe(400);
  });

  it('relaie un code inconnu', async () => {
    start(medislotDouble({ lookup: vi.fn(async () => Promise.reject(new ProblemError(PROBLEMS.notFound))) }));

    const response = await search();

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual(PROBLEMS.notFound);
  });

  it('bloque la session après trop de codes faux, sans plus interroger MediSlot', async () => {
    const lookup = vi.fn<MediSlotClient['lookup']>(async () => Promise.reject(new ProblemError(PROBLEMS.notFound)));
    start(medislotDouble({ lookup }));
    await search();
    await search();
    await search();

    const response = await search();

    expect(response.statusCode).toBe(429);
    expect(response.headers['retry-after']).toBe('60');
    expect(response.json()).toEqual(PROBLEMS.tooManyAttempts);
    expect(lookup).toHaveBeenCalledTimes(3);
  });

  it('ne bloque pas une autre session', async () => {
    start(medislotDouble({ lookup: vi.fn(async () => Promise.reject(new ProblemError(PROBLEMS.notFound))) }));
    await search();
    await search();
    await search();

    const response = await search({ code: CODE }, PREPARER_COOKIE);

    expect(response.statusCode).toBe(404);
  });

  it('relaie l’annulation par le médecin avec son detail', async () => {
    start(medislotDouble({ lookup: vi.fn(async () => Promise.reject(new ProblemError(CANCELLED))) }));

    const response = await search();

    expect(response.statusCode).toBe(410);
    expect(response.json()).toEqual(CANCELLED);
  });
});

describe('délivrance', () => {
  it('délivre au nom du pharmacien connecté, avec une clé d’idempotence', async () => {
    const { medislot } = start();

    const response = await dispense();

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(DISPENSE_RESULT);
    expect(medislot.dispense).toHaveBeenCalledWith({
      prescriptionId: PRESCRIPTION_ID,
      code: CODE,
      pharmacistRpps: '10000000001',
      idempotencyKey: IDEMPOTENCY_KEY,
    });
  });

  it('refuse un préparateur, même s’il appelle la route directement', async () => {
    const { medislot } = start();

    const response = await dispense(PREPARER_COOKIE);

    expect(response.statusCode).toBe(403);
    expect(response.json()).toEqual(PROBLEMS.role);
    expect(medislot.dispense).not.toHaveBeenCalled();
  });

  it('refuse un identifiant séquentiel', async () => {
    start();

    const response = await dispense(PHARMACIST_COOKIE, '3187');

    expect(response.statusCode).toBe(400);
  });

  it('inscrit chaque délivrance au journal', async () => {
    const { journal } = start();

    await dispense();

    expect(journal.entries()).toEqual([
      {
        prescriptionId: PRESCRIPTION_ID,
        numero: 1,
        pharmacistRpps: '10000000001',
        pharmacy: 'Pharmacie Bellevue',
        dispensedAt: '2026-12-09T10:42:00+01:00',
      },
    ]);
  });

  it('relaie le refus d’une ordonnance déjà délivrée, sans l’inscrire au journal', async () => {
    const { journal } = start(
      medislotDouble({ dispense: vi.fn(async () => Promise.reject(new ProblemError(PROBLEMS.alreadyDispensed))) }),
    );

    const response = await dispense();

    expect(response.statusCode).toBe(409);
    expect(journal.entries()).toEqual([]);
  });

  it('compte un code faux à la délivrance comme à la recherche', async () => {
    const dispenseMock = vi.fn<MediSlotClient['dispense']>(async () =>
      Promise.reject(new ProblemError(PROBLEMS.notFound)),
    );
    start(medislotDouble({ dispense: dispenseMock }));
    await dispense();
    await dispense();
    await dispense();

    const response = await dispense();

    expect(response.statusCode).toBe(429);
    expect(dispenseMock).toHaveBeenCalledTimes(3);
  });
});

describe('demande de validation', () => {
  it('enregistre la demande du préparateur', async () => {
    const { validations } = start();

    const response = await requestValidation();

    expect(response.statusCode).toBe(202);
    expect(validations.pending()).toEqual([
      {
        prescriptionId: PRESCRIPTION_ID,
        requestedBy: 'Léo Garcia',
        pharmacy: 'Pharmacie Bellevue',
        requestedAt: '2026-12-09T09:42:00.000Z',
      },
    ]);
  });

  it('répond 404 quand le code ne correspond pas à cette ordonnance', async () => {
    start(
      medislotDouble({
        lookup: vi.fn(async () => ({ ...structuredClone(PRESCRIPTION_FROM_MEDISLOT), id: '0b7e4d21-8c3a-4f6e-a1d5-7e9c2b4f6a18' })),
      }),
    );

    const response = await requestValidation();

    expect(response.statusCode).toBe(404);
  });

  it('répond 409 quand il ne reste rien à délivrer', async () => {
    start(
      medislotDouble({
        lookup: vi.fn(async () => ({
          ...structuredClone(PRESCRIPTION_FROM_MEDISLOT),
          renouvellement: { total: 1, effectuees: 1, prochaineDes: '2026-12-08' },
        })),
      }),
    );

    const response = await requestValidation();

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual(PROBLEMS.alreadyDispensed);
  });

  it('relaie l’annulation survenue entre la recherche et la demande', async () => {
    start(medislotDouble({ lookup: vi.fn(async () => Promise.reject(new ProblemError(CANCELLED))) }));

    const response = await requestValidation();

    expect(response.statusCode).toBe(410);
    expect(response.json().type).toBe('/erreurs/annulee');
  });

  it('retire la demande une fois l’ordonnance délivrée', async () => {
    const { validations } = start();
    await requestValidation();

    await dispense();

    expect(validations.pending()).toEqual([]);
  });
});

describe('protections transverses', () => {
  it('ne liste aucune ordonnance', async () => {
    start();

    const response = await app.inject({ method: 'GET', url: '/api/comptoir/ordonnances', headers: { cookie: PHARMACIST_COOKIE } });

    expect(response.statusCode).toBe(404);
  });

  it('pose les en-têtes de sécurité relevés par ZAP, sans CORS', async () => {
    start();

    const response = await app.inject({
      method: 'GET',
      url: '/api/comptoir/moi',
      headers: { cookie: PHARMACIST_COOKIE, origin: 'https://exemple.test' },
    });

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('signale MediSlot indisponible en 502', async () => {
    start(medislotDouble({ lookup: vi.fn(async () => Promise.reject(new ProblemError(PROBLEMS.unavailable))) }));

    const response = await search();

    expect(response.statusCode).toBe(502);
    expect(response.json()).toEqual(PROBLEMS.unavailable);
  });
});
