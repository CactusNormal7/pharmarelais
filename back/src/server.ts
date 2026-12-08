import { buildApp } from './app.ts';
import { createAttemptLimiter } from './attemptLimiter.ts';
import { FAILED_ATTEMPTS_WINDOW_SECONDS, loadConfig, MAX_FAILED_ATTEMPTS, RETRY_AFTER_SECONDS } from './config.ts';
import { createDispenseJournal } from './journal.ts';
import { createMediSlotClient } from './medislotClient.ts';
import { createDevSessions } from './sessions.ts';
import { createValidationQueue } from './validationQueue.ts';

const config = loadConfig();

const app = buildApp({
  logger: { redact: ['req.headers.cookie', 'req.headers.authorization'] },
  sessions: createDevSessions(),
  medislot: createMediSlotClient({
    baseUrl: config.medislotBaseUrl,
    tokenUrl: config.medislotTokenUrl,
    clientId: config.medislotClientId,
    clientSecret: config.medislotClientSecret,
  }),
  attempts: createAttemptLimiter({
    maxFailures: MAX_FAILED_ATTEMPTS,
    windowSeconds: FAILED_ATTEMPTS_WINDOW_SECONDS,
    blockSeconds: RETRY_AFTER_SECONDS,
  }),
  journal: createDispenseJournal(),
  validations: createValidationQueue(),
});

await app.listen({ host: config.host, port: config.port });
