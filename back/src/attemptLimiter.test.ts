import { describe, expect, it } from 'vitest';
import { createAttemptLimiter } from './attemptLimiter.ts';

const SESSION = 'essai';
const OTHER_SESSION = 'essai-preparateur';

function limiterAt(clock: { now: number }) {
  return createAttemptLimiter({ maxFailures: 3, windowSeconds: 600, blockSeconds: 60, now: () => clock.now });
}

describe('createAttemptLimiter', () => {
  it('laisse passer tant que le nombre de codes faux reste sous la limite', () => {
    const clock = { now: 0 };
    const limiter = limiterAt(clock);

    limiter.recordFailure(SESSION);
    limiter.recordFailure(SESSION);

    expect(limiter.retryAfterSeconds(SESSION)).toBeNull();
  });

  it('bloque pendant la durée prévue à la limite atteinte', () => {
    const clock = { now: 0 };
    const limiter = limiterAt(clock);
    limiter.recordFailure(SESSION);
    limiter.recordFailure(SESSION);
    limiter.recordFailure(SESSION);

    expect(limiter.retryAfterSeconds(SESSION)).toBe(60);
    clock.now = 45_500;
    expect(limiter.retryAfterSeconds(SESSION)).toBe(15);
    clock.now = 60_000;
    expect(limiter.retryAfterSeconds(SESSION)).toBeNull();
  });

  it('repart de zéro une fois le blocage terminé', () => {
    const clock = { now: 0 };
    const limiter = limiterAt(clock);
    limiter.recordFailure(SESSION);
    limiter.recordFailure(SESSION);
    limiter.recordFailure(SESSION);
    clock.now = 60_000;
    limiter.retryAfterSeconds(SESSION);

    limiter.recordFailure(SESSION);

    expect(limiter.retryAfterSeconds(SESSION)).toBeNull();
  });

  it('oublie les codes faux sortis de la fenêtre', () => {
    const clock = { now: 0 };
    const limiter = limiterAt(clock);
    limiter.recordFailure(SESSION);
    limiter.recordFailure(SESSION);

    clock.now = 601_000;
    limiter.recordFailure(SESSION);

    expect(limiter.retryAfterSeconds(SESSION)).toBeNull();
  });

  it('compte chaque session séparément', () => {
    const clock = { now: 0 };
    const limiter = limiterAt(clock);
    limiter.recordFailure(SESSION);
    limiter.recordFailure(SESSION);
    limiter.recordFailure(SESSION);

    expect(limiter.retryAfterSeconds(OTHER_SESSION)).toBeNull();
  });
});
