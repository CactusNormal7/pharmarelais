import { describe, expect, it } from 'vitest';
import { cameraErrorMessage, codeFromQrText } from './qrCode';

describe('codeFromQrText', () => {
  it('accepte un QR code qui contient exactement un code', () => {
    expect(codeFromQrText('K7QM3XWP9TDA')).toBe('K7QM3XWP9TDA');
  });

  it('accepte le code groupé par 4, en minuscules ou entouré d’espaces', () => {
    expect(codeFromQrText(' k7qm 3xwp-9tda\n')).toBe('K7QM3XWP9TDA');
  });

  it('refuse une adresse, même si elle contient un code', () => {
    expect(codeFromQrText('https://exemple.test/?code=K7QM3XWP9TDA')).toBeNull();
  });

  it('refuse un texte dont le nettoyage fabriquerait un code', () => {
    expect(codeFromQrText('K7QM3XWP9TDA!')).toBeNull();
    expect(codeFromQrText('K7QM-3XWP-9TDA-EXTRA')).toBeNull();
  });

  it('refuse un code hors de l’alphabet du contrat', () => {
    expect(codeFromQrText('K7QM3XWP9TD0')).toBeNull();
  });
});

describe('cameraErrorMessage', () => {
  it('explique un accès refusé', () => {
    expect(cameraErrorMessage(new DOMException('', 'NotAllowedError'))).toBe(
      "L'accès à la caméra a été refusé. Saisissez le code ou utilisez la douchette.",
    );
  });

  it('explique l’absence de caméra', () => {
    expect(cameraErrorMessage(new DOMException('', 'NotFoundError'))).toBe(
      'Aucune caméra détectée. Saisissez le code ou utilisez la douchette.',
    );
  });

  it('reste générique pour toute autre erreur', () => {
    expect(cameraErrorMessage(new Error('boom'))).toBe(
      'La caméra est indisponible. Saisissez le code ou utilisez la douchette.',
    );
  });
});
