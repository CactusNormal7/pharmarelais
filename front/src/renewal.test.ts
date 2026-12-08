import { describe, expect, it } from 'vitest';
import { describeRenewal } from './renewal';

const TODAY = '2026-12-09';

describe('describeRenewal', () => {
  it('n’affiche rien de particulier pour une ordonnance simple', () => {
    const renewal = describeRenewal({ total: 1, effectuees: 0, prochaineDes: '2026-12-08' }, TODAY);

    expect(renewal.progress).toBeNull();
    expect(renewal.buttonSuffix).toBe('');
    expect(renewal.canDispense).toBe(true);
    expect(renewal.notice).toBeNull();
  });

  it('annonce le renouvellement suivant quand sa date est passée', () => {
    const renewal = describeRenewal({ total: 3, effectuees: 1, prochaineDes: '2026-12-04' }, TODAY);

    expect(renewal.progress).toBe('Délivrance 2 sur 3');
    expect(renewal.notice).toBe('Possible depuis le 04/12/2026');
    expect(renewal.buttonSuffix).toBe(' (2/3)');
    expect(renewal.canDispense).toBe(true);
  });

  it('fait attendre un renouvellement avant sa date', () => {
    const renewal = describeRenewal({ total: 3, effectuees: 2, prochaineDes: '2027-01-04' }, TODAY);

    expect(renewal.canDispense).toBe(false);
    expect(renewal.isWaiting).toBe(true);
    expect(renewal.notice).toBe('Pas avant le 04/01/2027');
  });

  it('ne fait jamais attendre la première délivrance', () => {
    const renewal = describeRenewal({ total: 3, effectuees: 0, prochaineDes: '2027-01-04' }, TODAY);

    expect(renewal.canDispense).toBe(true);
    expect(renewal.isWaiting).toBe(false);
  });

  it('bloque une ordonnance dont toutes les délivrances sont faites', () => {
    const renewal = describeRenewal({ total: 3, effectuees: 3, prochaineDes: '2027-02-04' }, TODAY);

    expect(renewal.canDispense).toBe(false);
    expect(renewal.notice).toBe('Toutes les délivrances ont été effectuées.');
  });
});
