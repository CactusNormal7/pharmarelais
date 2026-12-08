export const CODE_LENGTH = 12;
export const CODE_GROUP_SIZE = 4;

// Même alphabet que le contrat (^[A-HJ-NP-Z2-9]{12}$) : I, O, 0 et 1 sont exclus
// parce qu'ils se confondent à la lecture sur l'écran de la patiente.
const CODE_CHARACTER_CLASS = 'A-HJ-NP-Z2-9';
const OUTSIDE_ALPHABET = new RegExp(`[^${CODE_CHARACTER_CLASS}]`, 'g');
const COMPLETE_CODE = new RegExp(`^[${CODE_CHARACTER_CLASS}]{${CODE_LENGTH}}$`);
const CODE_GROUP = new RegExp(`.{1,${CODE_GROUP_SIZE}}`, 'g');
const GROUP_SEPARATOR = ' ';

export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(OUTSIDE_ALPHABET, '').slice(0, CODE_LENGTH);
}

export function formatCode(code: string): string {
  return (code.match(CODE_GROUP) ?? []).join(GROUP_SEPARATOR);
}

export function isCompleteCode(code: string): boolean {
  return COMPLETE_CODE.test(code);
}
