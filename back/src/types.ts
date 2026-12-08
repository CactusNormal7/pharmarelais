// Données du comptoir. Le back ne lit que les champs dont il a besoin ; le reste traverse,
// et ce sont les schémas de réponse du contrat qui décident de ce qui sort.

export type Role = 'PHARMACIEN' | 'PREPARATEUR';

export interface Agent {
  nom: string;
  role: Role;
  pharmacie: string;
  // Seul un pharmacien a un RPPS : c'est lui qui est nommé dans chaque délivrance.
  rpps: string | null;
}

export interface Renewal {
  total: number;
  effectuees: number;
  prochaineDes: string;
}

export interface Prescription {
  id: string;
  renouvellement: Renewal;
  [field: string]: unknown;
}

export interface DispenseResult {
  id: string;
  statut: 'DELIVREE' | 'A_RENOUVELER';
  numero: number;
  restantes: number;
  delivreeLe: string;
  prochaineDes?: string;
}
