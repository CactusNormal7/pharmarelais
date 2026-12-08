import { dispense, requestValidation } from './api';
import type { DispenseResult, Role } from './types';

export interface RoleAction {
  label: string;
  send: (id: string, code: string) => Promise<DispenseResult | void>;
}

// Seul le pharmacien délivre ; le préparateur transmet au pharmacien. Le back revérifie le rôle
// de toute façon (403), ce choix ne fait que proposer le bon bouton.
const ACTIONS_BY_ROLE: Record<Role, RoleAction> = {
  PHARMACIEN: { label: 'Délivrer', send: dispense },
  PREPARATEUR: { label: 'Demander la validation', send: requestValidation },
};

export function actionForRole(role: Role): RoleAction {
  return ACTIONS_BY_ROLE[role];
}
