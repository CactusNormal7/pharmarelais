import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiProblemError,
  dispense,
  fetchMe,
  PROBLEM_TYPES,
  requestValidation,
  searchPrescription,
  UNAVAILABLE_MESSAGE,
} from './api';
import type { Prescription } from './types';

const CODE = 'K7QM3XWP9TDA';
const PRESCRIPTION_ID = '6f1c2a9e-4b7d-4e2a-9c3f-1d8e5b7a2c40';

const PRESCRIPTION: Prescription = {
  id: PRESCRIPTION_ID,
  patient: { nom: 'Leroy', prenom: 'Camille', dateNaissance: '1991-03-14' },
  prescripteur: { nom: 'Dr Julien Roche', specialite: 'cardiologue', rpps: '10000000000' },
  emiseLe: '2026-12-08',
  valableJusquAu: '2027-03-08',
  lignes: [{ medicament: 'Bisoprolol 2,5 mg', posologie: '1 comprimé le matin', duree: '30 jours' }],
  renouvellement: { total: 1, effectuees: 0, prochaineDes: '2026-12-08' },
};

function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function problemResponse(status: number, type: string, title: string, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify({ type, title, status }), {
    status,
    headers: { 'Content-Type': 'application/problem+json', ...headers },
  });
}

async function rejectionOf(promise: Promise<unknown>): Promise<ApiProblemError> {
  const error = await promise.catch((reason: unknown) => reason);
  expect(error).toBeInstanceOf(ApiProblemError);
  return error as ApiProblemError;
}

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
});

describe('searchPrescription', () => {
  it('envoie le code dans le corps d’un POST et renvoie l’ordonnance', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, PRESCRIPTION));

    await expect(searchPrescription(CODE)).resolves.toEqual(PRESCRIPTION);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/comptoir/recherche');
    expect(init?.method).toBe('POST');
    expect(init?.credentials).toBe('same-origin');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/json');
    expect(init?.body).toBe(JSON.stringify({ code: CODE }));
  });

  it('remonte l’erreur du back avec son title et son type', async () => {
    fetchMock.mockResolvedValue(
      problemResponse(404, PROBLEM_TYPES.notFound, 'Aucune ordonnance ne correspond à ce code.'),
    );

    const error = await rejectionOf(searchPrescription(CODE));

    expect(error.status).toBe(404);
    expect(error.problem.type).toBe('/erreurs/introuvable');
    expect(error.problem.title).toBe('Aucune ordonnance ne correspond à ce code.');
    expect(error.message).toBe('Aucune ordonnance ne correspond à ce code.');
    expect(error.retryAfterSeconds).toBeNull();
  });

  it('donne le délai d’attente sur un 429', async () => {
    fetchMock.mockResolvedValue(
      problemResponse(429, PROBLEM_TYPES.tooManyAttempts, 'Trop de codes incorrects. Réessayez dans une minute.', {
        'Retry-After': '60',
      }),
    );

    const error = await rejectionOf(searchPrescription(CODE));

    expect(error.retryAfterSeconds).toBe(60);
  });

  it('bloque 60 s par défaut sur un 429 sans Retry-After', async () => {
    fetchMock.mockResolvedValue(
      problemResponse(429, PROBLEM_TYPES.tooManyAttempts, 'Trop de codes incorrects. Réessayez dans une minute.'),
    );

    const error = await rejectionOf(searchPrescription(CODE));

    expect(error.retryAfterSeconds).toBe(60);
  });

  it('affiche un message de repli quand l’erreur n’est pas du problem+json', async () => {
    fetchMock.mockResolvedValue(new Response('<html>Bad Gateway</html>', { status: 502 }));

    const error = await rejectionOf(searchPrescription(CODE));

    expect(error.status).toBe(502);
    expect(error.problem.title).toBe(UNAVAILABLE_MESSAGE);
  });

  it('affiche le même message de repli quand le réseau est coupé', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    const error = await rejectionOf(searchPrescription(CODE));

    expect(error.problem.title).toBe(UNAVAILABLE_MESSAGE);
  });
});

describe('fetchMe', () => {
  it('lit la personne connectée', async () => {
    const me = { nom: 'Léo Garcia', role: 'PREPARATEUR', pharmacie: 'Pharmacie Bellevue' };
    fetchMock.mockResolvedValue(jsonResponse(200, me));

    await expect(fetchMe()).resolves.toEqual(me);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/comptoir/moi');
    expect(init?.method ?? 'GET').toBe('GET');
  });
});

describe('dispense', () => {
  it('délivre par l’identifiant en redonnant le code', async () => {
    const result = {
      id: PRESCRIPTION_ID,
      statut: 'DELIVREE',
      numero: 1,
      restantes: 0,
      delivreeLe: '2026-12-09T10:42:00+01:00',
    };
    fetchMock.mockResolvedValue(jsonResponse(200, result));

    await expect(dispense(PRESCRIPTION_ID, CODE)).resolves.toEqual(result);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`/api/comptoir/ordonnances/${PRESCRIPTION_ID}/delivrance`);
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify({ code: CODE }));
  });

  it('remonte le refus d’un préparateur', async () => {
    fetchMock.mockResolvedValue(problemResponse(403, '/erreurs/role', 'Seul un pharmacien peut valider la délivrance.'));

    const error = await rejectionOf(dispense(PRESCRIPTION_ID, CODE));

    expect(error.status).toBe(403);
    expect(error.problem.title).toBe('Seul un pharmacien peut valider la délivrance.');
  });
});

describe('requestValidation', () => {
  it('transmet la demande et ne renvoie rien sur 202', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 202 }));

    await expect(requestValidation(PRESCRIPTION_ID, CODE)).resolves.toBeUndefined();

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`/api/comptoir/ordonnances/${PRESCRIPTION_ID}/demande-validation`);
    expect(init?.body).toBe(JSON.stringify({ code: CODE }));
  });
});
