import { ApiProblemError, PROBLEM_TYPES, dispense, requestValidation } from './api';
import { formatDate, formatDateTime } from './format';
import type { DispenseResult, Role } from './types';

const GONE_STATUS = 410;
// Refus définitifs (énoncé F19) : réessayer ne changerait rien, le bouton disparaît.
const STATUSES_HIDING_ACTION = [403, 409, 410];
const VALIDATION_REQUESTED_MESSAGE = 'Demande envoyée au pharmacien';

export interface DispenseFailure {
  message: string;
  detail: string | null;
  badge: 'Annulée' | 'Bloquée' | null;
  hidesAction: boolean;
}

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

// La demande de validation (202) ne renvoie pas de corps : result est alors undefined.
export function describeSuccess(result: DispenseResult | void): string {
  if (!result) {
    return VALIDATION_REQUESTED_MESSAGE;
  }
  const { date, time } = formatDateTime(result.delivreeLe);
  if (result.statut === 'DELIVREE') {
    return `Délivrée le ${date} à ${time}`;
  }
  return describeRenewalRecorded(result, date, toClockTime(time));
}

// Le message du renouvellement écrit l'heure « 10:42 », comme la maquette.
function toClockTime(time: string): string {
  return time.replace(' h ', ':');
}

function describeRenewalRecorded(result: DispenseResult, date: string, clockTime: string): string {
  const recorded = `Délivrance ${result.numero} enregistrée le ${date} ${clockTime}.`;
  const remaining = `Reste ${result.restantes} délivrance(s)`;
  if (!result.prochaineDes) {
    return `${recorded} ${remaining}.`;
  }
  return `${recorded} ${remaining}, la prochaine à partir du ${formatDate(result.prochaineDes)}.`;
}

// Le badge se choisit sur le type, jamais sur le texte : seul /erreurs/annulee vient du prescripteur.
export function describeFailure(error: ApiProblemError): DispenseFailure {
  const { problem, status } = error;
  return {
    message: problem.title,
    detail: problem.detail ?? null,
    badge: badgeFor(status, problem.type),
    hidesAction: STATUSES_HIDING_ACTION.includes(status),
  };
}

function badgeFor(status: number, type: string): DispenseFailure['badge'] {
  if (status !== GONE_STATUS) {
    return null;
  }
  return type === PROBLEM_TYPES.cancelled ? 'Annulée' : 'Bloquée';
}
