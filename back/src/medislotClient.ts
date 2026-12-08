import { PROBLEMS, ProblemError, type Problem } from './problems.ts';
import type { DispenseResult, Prescription } from './types.ts';

const SCOPES = 'prescriptions:read prescriptions:dispense';
const MILLISECONDS_PER_SECOND = 1000;
// Marge pour ne pas envoyer un jeton qui expire pendant le trajet de la requête.
const TOKEN_EXPIRY_MARGIN_SECONDS = 30;
const DEFAULT_RETRY_AFTER_SECONDS = 60;
const UNAUTHORIZED_STATUS = 401;
const TOO_MANY_REQUESTS_STATUS = 429;
// Seuls les refus métier concernent le comptoir ; un 400, 401 ou 403 de MediSlot vient d'une
// erreur du back ou de sa configuration, et ne doit pas apparaître tel quel au pharmacien.
const RELAYED_STATUSES = new Set([404, 409, 410, 429]);

export interface MediSlotClientOptions {
  baseUrl: string;
  tokenUrl: string;
  clientId: string;
  clientSecret: string;
  fetch?: typeof fetch;
  now?: () => number;
}

export interface DispenseRequest {
  prescriptionId: string;
  code: string;
  pharmacistRpps: string;
  idempotencyKey: string;
}

export interface MediSlotClient {
  lookup(code: string): Promise<Prescription>;
  dispense(request: DispenseRequest): Promise<DispenseResult>;
}

interface AccessToken {
  value: string;
  expiresAt: number;
}

function isProblem(body: unknown): body is Problem {
  return typeof body === 'object' && body !== null && typeof (body as Problem).title === 'string';
}

function parseRetryAfter(header: string | null): number {
  const seconds = Number(header);
  return Number.isInteger(seconds) && seconds > 0 ? seconds : DEFAULT_RETRY_AFTER_SECONDS;
}

async function toProblemError(response: Response): Promise<ProblemError> {
  if (!RELAYED_STATUSES.has(response.status)) {
    return new ProblemError(PROBLEMS.unavailable);
  }
  const body: unknown = await response.json().catch(() => null);
  if (!isProblem(body)) {
    return new ProblemError(PROBLEMS.unavailable);
  }
  const retryAfterSeconds =
    response.status === TOO_MANY_REQUESTS_STATUS ? parseRetryAfter(response.headers.get('Retry-After')) : null;
  return new ProblemError(body, retryAfterSeconds);
}

export function createMediSlotClient({
  baseUrl,
  tokenUrl,
  clientId,
  clientSecret,
  fetch = globalThis.fetch,
  now = Date.now,
}: MediSlotClientOptions): MediSlotClient {
  let token: AccessToken | null = null;

  async function requestToken(): Promise<AccessToken> {
    const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    const response = await fetch(tokenUrl, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ grant_type: 'client_credentials', scope: SCOPES }).toString(),
    }).catch(() => null);
    if (!response?.ok) {
      throw new ProblemError(PROBLEMS.unavailable);
    }
    const { access_token: value, expires_in: expiresIn } = (await response.json()) as {
      access_token: string;
      expires_in: number;
    };
    return { value, expiresAt: now() + (expiresIn - TOKEN_EXPIRY_MARGIN_SECONDS) * MILLISECONDS_PER_SECOND };
  }

  async function accessToken(): Promise<string> {
    if (token === null || now() >= token.expiresAt) {
      token = await requestToken();
    }
    return token.value;
  }

  // Une coupure réseau est rejouée une fois. Sans risque pour la délivrance : la même
  // Idempotency-Key fait que MediSlot n'enregistre qu'une délivrance.
  async function send(path: string, body: unknown, headers: Record<string, string>): Promise<Response> {
    const init = async (): Promise<RequestInit> => ({
      method: 'POST',
      headers: { ...headers, Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    try {
      return await fetch(baseUrl + path, await init());
    } catch {
      return fetch(baseUrl + path, await init()).catch(() => {
        throw new ProblemError(PROBLEMS.unavailable);
      });
    }
  }

  async function call<T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
    let response = await send(path, body, headers);
    if (response.status === UNAUTHORIZED_STATUS) {
      token = null;
      response = await send(path, body, headers);
    }
    if (!response.ok) {
      throw await toProblemError(response);
    }
    return (await response.json()) as T;
  }

  return {
    lookup: (code) => call<Prescription>('/partner/prescriptions/lookup', { code }),
    dispense: ({ prescriptionId, code, pharmacistRpps, idempotencyKey }) =>
      call<DispenseResult>(
        `/partner/prescriptions/${encodeURIComponent(prescriptionId)}/dispense`,
        { code, pharmacienRpps: pharmacistRpps },
        { 'Idempotency-Key': idempotencyKey },
      ),
  };
}
