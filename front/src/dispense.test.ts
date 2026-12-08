import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dispense, requestValidation } from './api';
import { actionForRole } from './dispense';

vi.mock('./api', () => ({
  dispense: vi.fn(),
  requestValidation: vi.fn(),
}));

const PRESCRIPTION_ID = '6f1c2a9e-4b7d-4e2a-9c3f-1d8e5b7a2c40';
const CODE = 'K7QM3XWP9TDA';

describe('actionForRole', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('propose au pharmacien de délivrer', async () => {
    const action = actionForRole('PHARMACIEN');

    await action.send(PRESCRIPTION_ID, CODE);

    expect(action.label).toBe('Délivrer');
    expect(dispense).toHaveBeenCalledWith(PRESCRIPTION_ID, CODE);
    expect(requestValidation).not.toHaveBeenCalled();
  });

  it('propose au préparateur de demander la validation', async () => {
    const action = actionForRole('PREPARATEUR');

    await action.send(PRESCRIPTION_ID, CODE);

    expect(action.label).toBe('Demander la validation');
    expect(requestValidation).toHaveBeenCalledWith(PRESCRIPTION_ID, CODE);
    expect(dispense).not.toHaveBeenCalled();
  });
});
