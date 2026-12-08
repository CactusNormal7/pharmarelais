import { describe, expect, it } from 'vitest';
import { resolveView } from './navigation';

describe('resolveView', () => {
  it('affiche le comptoir sur /comptoir', () => {
    expect(resolveView('/comptoir', false)).toEqual({ view: 'counter', redirectTo: null });
  });

  it('affiche l’ordonnance quand elle est en mémoire', () => {
    expect(resolveView('/comptoir/ordonnance', true)).toEqual({ view: 'prescription', redirectTo: null });
  });

  it('renvoie au comptoir après un rechargement de /comptoir/ordonnance', () => {
    expect(resolveView('/comptoir/ordonnance', false)).toEqual({ view: 'counter', redirectTo: '/comptoir' });
  });

  it('renvoie au comptoir une adresse avec un identifiant saisie à la main', () => {
    expect(resolveView('/ordonnances/3187', false)).toEqual({ view: 'counter', redirectTo: '/comptoir' });
  });

  it('renvoie au comptoir depuis la racine', () => {
    expect(resolveView('/', false)).toEqual({ view: 'counter', redirectTo: '/comptoir' });
  });
});
