// Erreurs au format RFC 9457, avec les type et title du contrat du comptoir.
export interface Problem {
  type: string;
  title: string;
  status: number;
  detail?: string;
}

export const PROBLEMS = {
  invalid: { type: '/erreurs/invalide', title: 'Demande invalide', status: 400 },
  session: { type: '/erreurs/session', title: 'Reconnectez-vous', status: 401 },
  role: { type: '/erreurs/role', title: 'Seul un pharmacien peut valider la délivrance.', status: 403 },
  notFound: { type: '/erreurs/introuvable', title: 'Aucune ordonnance ne correspond à ce code.', status: 404 },
  unknownRoute: { type: '/erreurs/route-inconnue', title: "Cette adresse n'existe pas.", status: 404 },
  alreadyDispensed: { type: '/erreurs/deja-delivree', title: 'Cette ordonnance a déjà été délivrée.', status: 409 },
  tooManyAttempts: {
    type: '/erreurs/trop-d-essais',
    title: 'Trop de codes incorrects. Réessayez dans une minute.',
    status: 429,
  },
  unavailable: { type: '/erreurs/indisponible', title: 'Le service est momentanément indisponible.', status: 502 },
  internal: { type: '/erreurs/interne', title: 'Le service est momentanément indisponible.', status: 500 },
} as const satisfies Record<string, Problem>;

export class ProblemError extends Error {
  readonly problem: Problem;
  readonly retryAfterSeconds: number | null;

  constructor(problem: Problem, retryAfterSeconds: number | null = null) {
    super(problem.title);
    this.name = 'ProblemError';
    this.problem = problem;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
