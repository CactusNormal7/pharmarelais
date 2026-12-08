import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { usePrescriptionStore } from './prescription';

const CODE = 'K7QM3XWP9TDA';

// Exemple « simple » du contrat comptoir (POST /api/comptoir/recherche, 200).
const PRESCRIPTION = {
  id: '6f1c2a9e-4b7d-4e2a-9c3f-1d8e5b7a2c40',
  patient: { nom: 'Leroy', prenom: 'Camille', dateNaissance: '1991-03-14' },
  prescripteur: { nom: 'Dr Julien Roche', specialite: 'cardiologue', rpps: '10000000000' },
  emiseLe: '2026-12-08',
  valableJusquAu: '2027-03-08',
  lignes: [{ medicament: 'Bisoprolol 2,5 mg', posologie: '1 comprimé le matin', duree: '30 jours' }],
  renouvellement: { total: 1, effectuees: 0, prochaineDes: '2026-12-08' },
};

describe('usePrescriptionStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('ne contient aucune ordonnance au départ', () => {
    const store = usePrescriptionStore();

    expect(store.prescription).toBeNull();
    expect(store.code).toBeNull();
  });

  it('garde l’ordonnance et le code à l’ouverture', () => {
    const store = usePrescriptionStore();

    store.open(PRESCRIPTION, CODE);

    expect(store.prescription).toEqual(PRESCRIPTION);
    expect(store.code).toBe(CODE);
  });

  it('oublie l’ordonnance et le code au vidage', () => {
    const store = usePrescriptionStore();
    store.open(PRESCRIPTION, CODE);

    store.clear();

    expect(store.prescription).toBeNull();
    expect(store.code).toBeNull();
  });
});
