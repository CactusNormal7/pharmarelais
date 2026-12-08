import { parseRetryAfter } from './countdown';
import type { DispenseResult, Me, Prescription, Problem } from './types';

// Le front n'appelle que le back PharmaRelais, par le proxy du serveur de dev : même origine,
// donc le cookie SESSION part avec chaque requête, et aucune clé MediSlot n'existe ici.
const API_BASE = '/api/comptoir';

export const PROBLEM_TYPES = {
  invalid: '/erreurs/invalide',
  session: '/erreurs/session',
  role: '/erreurs/role',
  notFound: '/erreurs/introuvable',
  alreadyDispensed: '/erreurs/deja-delivree',
  tooEarly: '/erreurs/trop-tot',
  expired: '/erreurs/expiree',
  cancelled: '/erreurs/annulee',
  tooManyAttempts: '/erreurs/trop-d-essais',
} as const;

export const UNAVAILABLE_MESSAGE = 'Le service est momentanément indisponible.';

// Type par défaut de la RFC 9457, pour les pannes où le back n'a pas pu répondre lui-même.
const UNAVAILABLE_TYPE = 'about:blank';
const NETWORK_FAILURE_STATUS = 0;
const TOO_MANY_REQUESTS_STATUS = 429;

export class ApiProblemError extends Error {
  constructor(
    public readonly status: number,
    public readonly problem: Problem,
    public readonly retryAfterSeconds: number | null = null,
  ) {
    super(problem.title);
    this.name = 'ApiProblemError';
  }
}

function unavailable(status: number): ApiProblemError {
  return new ApiProblemError(status, { type: UNAVAILABLE_TYPE, title: UNAVAILABLE_MESSAGE, status });
}

function isProblem(body: unknown): body is Problem {
  return typeof body === 'object' && body !== null && typeof (body as Problem).title === 'string';
}

async function toApiProblemError(response: Response): Promise<ApiProblemError> {
  const body: unknown = await response.json().catch(() => null);
  if (!isProblem(body)) {
    return unavailable(response.status);
  }
  const retryAfterSeconds =
    response.status === TOO_MANY_REQUESTS_STATUS ? parseRetryAfter(response.headers.get('Retry-After')) : null;
  return new ApiProblemError(response.status, body, retryAfterSeconds);
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(API_BASE + path, { ...init, credentials: 'same-origin' });
  } catch {
    throw unavailable(NETWORK_FAILURE_STATUS);
  }
  if (!response.ok) {
    throw await toApiProblemError(response);
  }
  return response;
}

function postCode(path: string, code: string): Promise<Response> {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
}

function prescriptionPath(id: string, action: string): string {
  return `/ordonnances/${encodeURIComponent(id)}/${action}`;
}

export async function fetchMe(): Promise<Me> {
  const response = await request('/moi');
  return response.json();
}

export async function searchPrescription(code: string): Promise<Prescription> {
  const response = await postCode('/recherche', code);
  return response.json();
}

export async function dispense(id: string, code: string): Promise<DispenseResult> {
  const response = await postCode(prescriptionPath(id, 'delivrance'), code);
  return response.json();
}

export async function requestValidation(id: string, code: string): Promise<void> {
  await postCode(prescriptionPath(id, 'demande-validation'), code);
}
