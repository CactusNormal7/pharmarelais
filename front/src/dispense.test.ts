import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProblemError, PROBLEM_TYPES, dispense, requestValidation } from './api';
import { actionForRole, describeFailure, describeSuccess } from './dispense';
import type { Problem } from './types';

// Seuls les appels réseau sont simulés : ApiProblemError et PROBLEM_TYPES restent les vrais.
vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  dispense: vi.fn(),
  requestValidation: vi.fn(),
}));

const PRESCRIPTION_ID = '6f1c2a9e-4b7d-4e2a-9c3f-1d8e5b7a2c40';
const RENEWABLE_PRESCRIPTION_ID = '0b7e4d21-8c3a-4f6e-a1d5-7e9c2b4f6a18';
const CODE = 'K7QM3XWP9TDA';
const DISPENSED_AT = '2026-12-09T10:42:00+01:00';

function problemError(problem: Problem): ApiProblemError {
  return new ApiProblemError(problem.status, problem);
}

describe('actionForRole', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('propose au pharmacien de délivrer', async () => {
    const action = actionForRole('PHARMACIEN');

    await action.send(PRESCRIPTION_ID, CODE);

    expect(action.label).toBe('Délivrer');
    expect(dispense).toHaveBeenCalledWith(PRESCRIPTION_ID, CODE);
    expect(requestValidation).not.toHaveBeenCalled();
  });

  it('propose au préparateur de demander la validation', async () => {
    const action = actionForRole('PREPARATEUR');

    await action.send(PRESCRIPTION_ID, CODE);

    expect(action.label).toBe('Demander la validation');
    expect(requestValidation).toHaveBeenCalledWith(PRESCRIPTION_ID, CODE);
    expect(dispense).not.toHaveBeenCalled();
  });
});

describe('describeSuccess', () => {
  it('annonce une délivrance complète avec sa date et son heure', () => {
    const message = describeSuccess({
      id: PRESCRIPTION_ID,
      statut: 'DELIVREE',
      numero: 1,
      restantes: 0,
      delivreeLe: DISPENSED_AT,
    });

    expect(message).toBe('Délivrée le 09/12/2026 à 10 h 42');
  });

  it('annonce un renouvellement avec ce qu’il reste et la prochaine date', () => {
    const message = describeSuccess({
      id: RENEWABLE_PRESCRIPTION_ID,
      statut: 'A_RENOUVELER',
      numero: 2,
      restantes: 1,
      delivreeLe: DISPENSED_AT,
      prochaineDes: '2027-01-04',
    });

    expect(message).toBe(
      'Délivrance 2 enregistrée le 09/12/2026 10:42. Reste 1 délivrance(s), la prochaine à partir du 04/01/2027.',
    );
  });

  it('confirme la demande de validation du préparateur (202 sans corps)', () => {
    expect(describeSuccess(undefined)).toBe('Demande envoyée au pharmacien');
  });
});

describe('describeFailure', () => {
  it('affiche le refus de rôle et retire le bouton (403)', () => {
    const failure = describeFailure(
      problemError({ type: PROBLEM_TYPES.role, title: 'Seul un pharmacien peut valider la délivrance.', status: 403 }),
    );

    expect(failure.message).toBe('Seul un pharmacien peut valider la délivrance.');
    expect(failure.hidesAction).toBe(true);
  });

  it('garde le bouton après une erreur passagère, pour pouvoir réessayer (429)', () => {
    const failure = describeFailure(
      problemError({
        type: PROBLEM_TYPES.tooManyAttempts,
        title: 'Trop de codes incorrects. Réessayez dans une minute.',
        status: 429,
      }),
    );

    expect(failure.hidesAction).toBe(false);
  });

  it('retire le bouton sans badge pour une ordonnance déjà délivrée', () => {
    const failure = describeFailure(
      problemError({ type: PROBLEM_TYPES.alreadyDispensed, title: 'Cette ordonnance a déjà été délivrée.', status: 409 }),
    );

    expect(failure.hidesAction).toBe(true);
    expect(failure.badge).toBeNull();
  });

  it('montre la date possible pour un renouvellement trop tôt', () => {
    const failure = describeFailure(
      problemError({
        type: PROBLEM_TYPES.tooEarly,
        title: "Le prochain renouvellement n'est pas encore possible.",
        detail: 'Possible à partir du 04/01/2027.',
        status: 409,
      }),
    );

    expect(failure.detail).toBe('Possible à partir du 04/01/2027.');
    expect(failure.hidesAction).toBe(true);
  });

  it('marque « Annulée » une ordonnance annulée par le prescripteur', () => {
    const failure = describeFailure(
      problemError({
        type: PROBLEM_TYPES.cancelled,
        title: 'Le prescripteur a annulé cette ordonnance.',
        detail: 'Ne délivrez pas. Orientez le patient vers son médecin.',
        status: 410,
      }),
    );

    expect(failure.badge).toBe('Annulée');
    expect(failure.detail).toBe('Ne délivrez pas. Orientez le patient vers son médecin.');
    expect(failure.hidesAction).toBe(true);
  });

  it('marque « Bloquée » une ordonnance expirée', () => {
    const failure = describeFailure(
      problemError({ type: PROBLEM_TYPES.expired, title: "Cette ordonnance n'est plus valable.", status: 410 }),
    );

    expect(failure.badge).toBe('Bloquée');
  });
});
