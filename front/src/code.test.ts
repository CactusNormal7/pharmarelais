import { describe, expect, it } from 'vitest';
import { formatCode, isCompleteCode, normalizeCode } from './code';

describe('normalizeCode', () => {
  it('met le code en majuscules', () => {
    expect(normalizeCode('k7qm3xwp9tda')).toBe('K7QM3XWP9TDA');
  });

  it('retire les tirets et les espaces d’un code collé', () => {
    expect(normalizeCode('K7QM-3XWP 9TDA')).toBe('K7QM3XWP9TDA');
  });

  it('coupe au-delà de 12 caractères', () => {
    expect(normalizeCode('K7QM3XWP9TDA99')).toBe('K7QM3XWP9TDA');
  });

  it('retire les caractères ambigus 0, O, 1 et I', () => {
    expect(normalizeCode('O0I1')).toBe('');
  });
});

describe('formatCode', () => {
  it('groupe un code complet par 4', () => {
    expect(formatCode('K7QM3XWP9TDA')).toBe('K7QM 3XWP 9TDA');
  });

  it('laisse un groupe incomplet tel quel', () => {
    expect(formatCode('4821')).toBe('4821');
  });

  it('renvoie une chaîne vide pour un code vide', () => {
    expect(formatCode('')).toBe('');
  });
});

describe('isCompleteCode', () => {
  it('refuse un code trop court', () => {
    expect(isCompleteCode('4821')).toBe(false);
  });

  it('accepte un code de 12 caractères', () => {
    expect(isCompleteCode('K7QM3XWP9TDA')).toBe(true);
  });
});
