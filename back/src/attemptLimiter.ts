const MILLISECONDS_PER_SECOND = 1000;

export interface AttemptLimiterOptions {
  maxFailures: number;
  windowSeconds: number;
  blockSeconds: number;
  now?: () => number;
}

export interface AttemptLimiter {
  recordFailure(sessionId: string): void;
  retryAfterSeconds(sessionId: string): number | null;
}

// Un code de 12 caractères ne se devine pas, à condition de ne pas laisser essayer sans fin :
// au-delà de maxFailures codes faux en windowSeconds, la session attend blockSeconds.
export function createAttemptLimiter({
  maxFailures,
  windowSeconds,
  blockSeconds,
  now = Date.now,
}: AttemptLimiterOptions): AttemptLimiter {
  const failuresBySession = new Map<string, number[]>();

  function recentFailures(sessionId: string): number[] {
    const windowStart = now() - windowSeconds * MILLISECONDS_PER_SECOND;
    const recent = (failuresBySession.get(sessionId) ?? []).filter((failedAt) => failedAt > windowStart);
    failuresBySession.set(sessionId, recent);
    return recent;
  }

  function recordFailure(sessionId: string): void {
    recentFailures(sessionId).push(now());
  }

  function retryAfterSeconds(sessionId: string): number | null {
    const failures = recentFailures(sessionId);
    if (failures.length < maxFailures) {
      return null;
    }
    const blockedUntil = failures[failures.length - 1] + blockSeconds * MILLISECONDS_PER_SECOND;
    const remaining = blockedUntil - now();
    if (remaining <= 0) {
      failuresBySession.delete(sessionId);
      return null;
    }
    return Math.ceil(remaining / MILLISECONDS_PER_SECOND);
  }

  return { recordFailure, retryAfterSeconds };
}
