import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import Fastify, { type FastifyError, type FastifyInstance, type FastifyReply, type FastifyServerOptions } from 'fastify';
import { COUNTER_CONTRACT_PATH, loadContractSchemas } from './contract.ts';
import { counterRoutes, type CounterDependencies } from './counterRoutes.ts';
import { PROBLEMS, ProblemError, type Problem } from './problems.ts';

const COUNTER_PREFIX = '/api/comptoir';
const PROBLEM_CONTENT_TYPE = 'application/problem+json';
const FIRST_SERVER_ERROR_STATUS = 500;

export type AppDependencies = Omit<CounterDependencies, 'newIdempotencyKey' | 'now'> &
  Partial<Pick<CounterDependencies, 'newIdempotencyKey' | 'now'>> & {
    logger?: FastifyServerOptions['logger'];
  };

function sendProblem(reply: FastifyReply, problem: Problem, retryAfterSeconds: number | null = null): FastifyReply {
  reply.code(problem.status).type(PROBLEM_CONTENT_TYPE);
  if (retryAfterSeconds !== null) {
    reply.header('Retry-After', String(retryAfterSeconds));
  }
  return reply.send(problem);
}

export function buildApp({ logger = false, newIdempotencyKey = randomUUID, now = () => new Date(), ...deps }: AppDependencies): FastifyInstance {
  // removeAdditional désactivé : un champ en trop doit être refusé, pas retiré en silence.
  const app = Fastify({ logger, ajv: { customOptions: { removeAdditional: false, coerceTypes: false } } });

  for (const schema of loadContractSchemas(COUNTER_CONTRACT_PATH)) {
    app.addSchema(schema);
  }
  app.register(cookie);

  // En-têtes relevés par le scan ZAP. Aucun en-tête CORS : le front est servi sur la même origine.
  app.addHook('onSend', async (_request, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Cache-Control', 'no-store');
  });

  app.setErrorHandler((error: FastifyError | ProblemError, request, reply) => {
    if (error instanceof ProblemError) {
      return sendProblem(reply, error.problem, error.retryAfterSeconds);
    }
    const status = error.statusCode ?? FIRST_SERVER_ERROR_STATUS;
    if (error.validation !== undefined || status < FIRST_SERVER_ERROR_STATUS) {
      return sendProblem(reply, PROBLEMS.invalid);
    }
    request.log.error(error);
    return sendProblem(reply, PROBLEMS.internal);
  });

  app.setNotFoundHandler((_request, reply) => sendProblem(reply, PROBLEMS.unknownRoute));

  app.register(counterRoutes, { prefix: COUNTER_PREFIX, ...deps, newIdempotencyKey, now });
  return app;
}
