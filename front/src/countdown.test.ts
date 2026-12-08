import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCountdown, DEFAULT_RETRY_SECONDS, parseRetryAfter } from './countdown';

describe('parseRetryAfter', () => {
  it('lit un nombre de secondes', () => {
    expect(parseRetryAfter('60')).toBe(60);
    expect(parseRetryAfter('5')).toBe(5);
  });

  it('retombe sur 60 s quand l’en-tête est absent ou inexploitable', () => {
    expect(DEFAULT_RETRY_SECONDS).toBe(60);
    expect(parseRetryAfter(null)).toBe(60);
    expect(parseRetryAfter('')).toBe(60);
    expect(parseRetryAfter('abc')).toBe(60);
    expect(parseRetryAfter('0')).toBe(60);
    expect(parseRetryAfter('-5')).toBe(60);
    expect(parseRetryAfter('Wed, 09 Dec 2026 10:42:00 GMT')).toBe(60);
  });
});

describe('createCountdown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('annonce chaque seconde restante jusqu’à zéro, puis s’arrête', () => {
    const onTick = vi.fn();
    createCountdown(onTick).start(3);

    vi.advanceTimersByTime(10_000);

    expect(onTick.mock.calls.map(([secondsLeft]) => secondsLeft)).toEqual([3, 2, 1, 0]);
  });

  it('cesse d’annoncer après stop', () => {
    const onTick = vi.fn();
    const countdown = createCountdown(onTick);
    countdown.start(3);

    vi.advanceTimersByTime(1_000);
    countdown.stop();
    vi.advanceTimersByTime(10_000);

    expect(onTick.mock.calls.map(([secondsLeft]) => secondsLeft)).toEqual([3, 2]);
  });

  it('repart de zéro quand on relance un décompte en cours', () => {
    const onTick = vi.fn();
    const countdown = createCountdown(onTick);
    countdown.start(5);
    vi.advanceTimersByTime(1_000);

    countdown.start(2);
    vi.advanceTimersByTime(10_000);

    expect(onTick.mock.calls.map(([secondsLeft]) => secondsLeft)).toEqual([5, 4, 2, 1, 0]);
  });
});
