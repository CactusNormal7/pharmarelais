import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, todayInParis } from './format';

describe('formatDate', () => {
  it('affiche une date du contrat au format français', () => {
    expect(formatDate('2026-12-08')).toBe('08/12/2026');
  });
});

describe('formatDateTime', () => {
  it('sépare la date et l’heure à l’heure de Paris', () => {
    expect(formatDateTime('2026-12-09T10:42:00+01:00')).toEqual({ date: '09/12/2026', time: '10 h 42' });
  });

  it('convertit une heure UTC à l’heure de Paris, y compris le changement de jour', () => {
    expect(formatDateTime('2026-12-08T23:30:00Z')).toEqual({ date: '09/12/2026', time: '00 h 30' });
  });
});

describe('todayInParis', () => {
  it('donne la date du jour à Paris au format du contrat', () => {
    expect(todayInParis(new Date('2026-12-09T10:42:00+01:00'))).toBe('2026-12-09');
  });

  it('passe au lendemain à minuit à Paris, même si UTC est encore la veille', () => {
    expect(todayInParis(new Date('2026-12-08T23:30:00Z'))).toBe('2026-12-09');
  });
});
