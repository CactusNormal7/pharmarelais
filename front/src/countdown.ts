export const DEFAULT_RETRY_SECONDS = 60;

const ONE_SECOND_MS = 1000;

// Le contrat envoie Retry-After en secondes. Sans valeur exploitable (absente, date HTTP, nombre
// invalide), on bloque une minute plutôt que de laisser réessayer aussitôt.
export function parseRetryAfter(header: string | null): number {
  const seconds = Number(header);
  return Number.isInteger(seconds) && seconds > 0 ? seconds : DEFAULT_RETRY_SECONDS;
}

export interface Countdown {
  start(seconds: number): void;
  stop(): void;
}

export function createCountdown(onTick: (secondsLeft: number) => void): Countdown {
  let timer: ReturnType<typeof setInterval> | null = null;

  function stop(): void {
    if (timer === null) {
      return;
    }
    clearInterval(timer);
    timer = null;
  }

  function start(seconds: number): void {
    stop();
    let secondsLeft = seconds;
    onTick(secondsLeft);
    if (secondsLeft <= 0) {
      return;
    }
    timer = setInterval(() => {
      secondsLeft -= 1;
      onTick(secondsLeft);
      if (secondsLeft === 0) {
        stop();
      }
    }, ONE_SECOND_MS);
  }

  return { start, stop };
}
