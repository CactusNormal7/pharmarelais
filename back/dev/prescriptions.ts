// Ordonnances fictives du faux MediSlot, une par cas à tester au comptoir.
// Codes tirés dans l'alphabet du contrat (ni 0, O, 1 ni I).

export const SEED_CODES = {
  simple: 'K7QM3XWP9TDA',
  renewable: 'M3TF8RWQ2KHN',
  cancelled: 'P4XB7NC2DJ9V',
  expired: 'H8ZV3QK6RT2W',
} as const;

export const SEED_IDS = {
  simple: '6f1c2a9e-4b7d-4e2a-9c3f-1d8e5b7a2c40',
  renewable: '0b7e4d21-8c3a-4f6e-a1d5-7e9c2b4f6a18',
  cancelled: '9a4e1c7b-2d5f-4b8a-b3e6-0c1d2e3f4a5b',
  expired: '3c8d5e2f-7a1b-4c9d-8e6f-2b4a6c8e0d1f',
} as const;

export interface PartnerPrescription {
  id: string;
  patient: { nom: string; prenom: string; dateNaissance: string };
  prescripteur: { nom: string; specialite: string; rpps: string };
  emiseLe: string;
  valableJusquAu: string;
  lignes: { medicament: string; posologie: string; duree: string }[];
  renouvellement: { total: number; effectuees: number; prochaineDes: string };
}

export interface StoredPrescription {
  code: string;
  isCancelled: boolean;
  prescription: PartnerPrescription;
}

const DR_ROCHE = { nom: 'Dr Julien Roche', specialite: 'cardiologue', rpps: '10000000000' };

export function createSeedPrescriptions(): StoredPrescription[] {
  return [
    {
      code: SEED_CODES.simple,
      isCancelled: false,
      prescription: {
        id: SEED_IDS.simple,
        patient: { nom: 'Leroy', prenom: 'Camille', dateNaissance: '1991-03-14' },
        prescripteur: DR_ROCHE,
        emiseLe: '2026-12-08',
        valableJusquAu: '2027-03-08',
        lignes: [
          { medicament: 'Bisoprolol 2,5 mg', posologie: '1 comprimé le matin', duree: '30 jours' },
          { medicament: 'Atorvastatine 10 mg', posologie: '1 comprimé le soir', duree: '90 jours' },
        ],
        renouvellement: { total: 1, effectuees: 0, prochaineDes: '2026-12-08' },
      },
    },
    {
      code: SEED_CODES.renewable,
      isCancelled: false,
      prescription: {
        id: SEED_IDS.renewable,
        patient: { nom: 'Martin', prenom: 'Hugo', dateNaissance: '1958-06-02' },
        prescripteur: DR_ROCHE,
        emiseLe: '2026-11-04',
        valableJusquAu: '2027-02-04',
        lignes: [
          { medicament: 'Metformine 1000 mg', posologie: '1 comprimé matin et soir', duree: '1 mois, à renouveler 2 fois' },
        ],
        renouvellement: { total: 3, effectuees: 1, prochaineDes: '2026-12-04' },
      },
    },
    {
      code: SEED_CODES.cancelled,
      isCancelled: true,
      prescription: {
        id: SEED_IDS.cancelled,
        patient: { nom: 'Ferrand', prenom: 'Yanis', dateNaissance: '1984-10-21' },
        prescripteur: DR_ROCHE,
        emiseLe: '2026-12-02',
        valableJusquAu: '2027-03-02',
        lignes: [{ medicament: 'Ramipril 5 mg', posologie: '1 comprimé le matin', duree: '30 jours' }],
        renouvellement: { total: 1, effectuees: 0, prochaineDes: '2026-12-02' },
      },
    },
    {
      code: SEED_CODES.expired,
      isCancelled: false,
      prescription: {
        id: SEED_IDS.expired,
        patient: { nom: 'Marchand', prenom: 'Inès', dateNaissance: '1975-01-30' },
        prescripteur: DR_ROCHE,
        emiseLe: '2026-09-03',
        valableJusquAu: '2026-12-03',
        lignes: [{ medicament: 'Amlodipine 5 mg', posologie: '1 comprimé le matin', duree: '30 jours' }],
        renouvellement: { total: 1, effectuees: 0, prochaineDes: '2026-09-03' },
      },
    },
  ];
}
