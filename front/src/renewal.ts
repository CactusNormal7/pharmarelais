import { formatDate } from './format';
import type { Renewal } from './types';

const SINGLE_DISPENSE_TOTAL = 1;

export interface RenewalDescription {
  progress: string | null;
  buttonSuffix: string;
  canDispense: boolean;
  notice: string | null;
  isWaiting: boolean;
}

// Les dates du contrat sont au format AAAA-MM-JJ : leur ordre alphabétique est l'ordre chronologique.
function isBefore(isoDate: string, otherIsoDate: string): boolean {
  return isoDate < otherIsoDate;
}

export function describeRenewal(renewal: Renewal, today: string): RenewalDescription {
  const { total, effectuees, prochaineDes } = renewal;
  const isRenewable = total > SINGLE_DISPENSE_TOTAL;

  if (effectuees >= total) {
    return {
      progress: null,
      buttonSuffix: '',
      canDispense: false,
      notice: 'Toutes les délivrances ont été effectuées.',
      isWaiting: false,
    };
  }

  const nextNumber = effectuees + 1;
  // Seuls les renouvellements attendent leur date : la première délivrance est possible tout de suite.
  const isWaiting = effectuees > 0 && isBefore(today, prochaineDes);

  return {
    progress: isRenewable ? `Délivrance ${nextNumber} sur ${total}` : null,
    buttonSuffix: isRenewable ? ` (${nextNumber}/${total})` : '',
    canDispense: !isWaiting,
    notice: describeNextDate(effectuees, prochaineDes, isWaiting),
    isWaiting,
  };
}

function describeNextDate(effectuees: number, prochaineDes: string, isWaiting: boolean): string | null {
  if (isWaiting) {
    return `Pas avant le ${formatDate(prochaineDes)}`;
  }
  if (effectuees > 0) {
    return `Possible depuis le ${formatDate(prochaineDes)}`;
  }
  return null;
}
