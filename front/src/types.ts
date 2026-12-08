// Données échangées avec l'API du comptoir, telles que les décrit
// contracts/pharmarelais-comptoir.openapi.json. Les noms de champs sont ceux du contrat.

export type Role = 'PHARMACIEN' | 'PREPARATEUR';

export interface Me {
  nom: string;
  role: Role;
  pharmacie: string;
}

export interface Renewal {
  total: number;
  effectuees: number;
  prochaineDes: string;
}

export interface PrescriptionLine {
  medicament: string;
  posologie: string;
  duree: string;
}

export interface Prescription {
  id: string;
  patient: {
    nom: string;
    prenom: string;
    dateNaissance: string;
  };
  prescripteur: {
    nom: string;
    specialite: string;
    rpps: string;
  };
  emiseLe: string;
  valableJusquAu: string;
  lignes: PrescriptionLine[];
  renouvellement: Renewal;
}

export type DispenseStatus = 'DELIVREE' | 'A_RENOUVELER';

export interface DispenseResult {
  id: string;
  statut: DispenseStatus;
  numero: number;
  restantes: number;
  delivreeLe: string;
  prochaineDes?: string;
}

// Erreur au format RFC 9457 (application/problem+json).
export interface Problem {
  type: string;
  title: string;
  status: number;
  detail?: string;
}
