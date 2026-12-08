import { isCompleteCode } from './code';

// Un QR code est une saisie extérieure : il n'est accepté que s'il contient exactement un code
// d'ordonnance (espaces et tirets de groupement tolérés). Contrairement à la saisie au clavier,
// on ne nettoie pas : une adresse ou un texte qui contiendrait un code par hasard est refusé.
const GROUPING_CHARACTERS = /[\s-]/g;

export const QR_NOT_A_CODE_MESSAGE = "Ce QR code ne contient pas de code d'ordonnance.";

const FALLBACK = 'Saisissez le code ou utilisez la douchette.';
const CAMERA_ERROR_MESSAGES: Record<string, string> = {
  NotAllowedError: `L'accès à la caméra a été refusé. ${FALLBACK}`,
  NotFoundError: `Aucune caméra détectée. ${FALLBACK}`,
};
const DEFAULT_CAMERA_ERROR_MESSAGE = `La caméra est indisponible. ${FALLBACK}`;

export function codeFromQrText(text: string): string | null {
  const candidate = text.replace(GROUPING_CHARACTERS, '').toUpperCase();
  return isCompleteCode(candidate) ? candidate : null;
}

export function cameraErrorMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  return CAMERA_ERROR_MESSAGES[name] ?? DEFAULT_CAMERA_ERROR_MESSAGE;
}

export function isCameraSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getUserMedia === 'function';
}
