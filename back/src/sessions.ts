import type { Agent } from './types.ts';

// Sessions de développement : la connexion des agents n'est pas dans le périmètre du TP.
// Le cookie SESSION=essai ouvre une session pharmacien, SESSION=essai-preparateur une session préparateur.
export function createDevSessions(): ReadonlyMap<string, Agent> {
  return new Map<string, Agent>([
    ['essai', { nom: 'Nadia Benali', role: 'PHARMACIEN', pharmacie: 'Pharmacie Bellevue', rpps: '10000000001' }],
    ['essai-preparateur', { nom: 'Léo Garcia', role: 'PREPARATEUR', pharmacie: 'Pharmacie Bellevue', rpps: null }],
  ]);
}
