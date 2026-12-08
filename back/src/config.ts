// Configuration lue dans l'environnement (fichier .env en local, jamais versionné).
// Un secret manquant arrête le démarrage : mieux vaut refuser de démarrer que démarrer sans protection.

export const MAX_FAILED_ATTEMPTS = 5;
export const FAILED_ATTEMPTS_WINDOW_SECONDS = 600;
export const RETRY_AFTER_SECONDS = 60;
const DEFAULT_PORT = 4010;
const DEFAULT_MEDISLOT_PORT = 4011;

export interface Config {
  host: string;
  port: number;
  medislotPort: number;
  medislotBaseUrl: string;
  medislotTokenUrl: string;
  medislotClientId: string;
  medislotClientSecret: string;
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (value === undefined || value.trim() === '') {
    throw new Error(`Variable d'environnement manquante : ${name} (voir back/.env.example)`);
  }
  return value;
}

function port(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined) {
    return fallback;
  }
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`Port invalide pour ${name} : ${raw}`);
  }
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    host: env.HOST ?? '127.0.0.1',
    port: port(env, 'PORT', DEFAULT_PORT),
    medislotPort: port(env, 'MEDISLOT_PORT', DEFAULT_MEDISLOT_PORT),
    medislotBaseUrl: required(env, 'MEDISLOT_BASE_URL'),
    medislotTokenUrl: required(env, 'MEDISLOT_TOKEN_URL'),
    medislotClientId: required(env, 'MEDISLOT_CLIENT_ID'),
    medislotClientSecret: required(env, 'MEDISLOT_CLIENT_SECRET'),
  };
}
