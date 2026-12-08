const PHARMACY_TIME_ZONE = 'Europe/Paris';

const PARIS_DATE_TIME = new Intl.DateTimeFormat('fr-FR', {
  timeZone: PHARMACY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

// Le format en-CA donne directement AAAA-MM-JJ, celui des dates du contrat.
const PARIS_ISO_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: PHARMACY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function todayInParis(now: Date = new Date()): string {
  return PARIS_ISO_DATE.format(now);
}

// Une date seule du contrat (« 2026-12-08 ») n'a pas d'heure : on la découpe
// sans passer par Date, qui la lirait en UTC et pourrait décaler le jour.
export function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

export function formatDateTime(isoDateTime: string): { date: string; time: string } {
  const parts = PARIS_DATE_TIME.formatToParts(new Date(isoDateTime));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';

  return {
    date: `${part('day')}/${part('month')}/${part('year')}`,
    time: `${part('hour')} h ${part('minute')}`,
  };
}
