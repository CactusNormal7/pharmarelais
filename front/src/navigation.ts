export const COUNTER_PATH = '/comptoir';
export const PRESCRIPTION_PATH = '/comptoir/ordonnance';

interface ViewResolution {
  view: 'counter' | 'prescription';
  redirectTo: string | null;
}

// L'ordonnance ne vit qu'en mémoire : sans elle (rechargement, adresse tapée à la main),
// toute adresse autre que le comptoir y ramène, sans jamais lire d'identifiant dans l'URL.
export function resolveView(pathname: string, hasPrescription: boolean): ViewResolution {
  if (pathname === PRESCRIPTION_PATH && hasPrescription) {
    return { view: 'prescription', redirectTo: null };
  }
  if (pathname === COUNTER_PATH) {
    return { view: 'counter', redirectTo: null };
  }
  return { view: 'counter', redirectTo: COUNTER_PATH };
}
