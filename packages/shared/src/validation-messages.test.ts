import { describe, expect, it } from 'vitest';
import { characterCount, minLengthHint, minLengthMessage } from './validation-messages.js';

describe('validation-messages (HU-096, T-096-36)', () => {
  it('uses the singular for 1', () => {
    expect(characterCount(1)).toBe('1 carácter');
  });

  it('uses the plural for 0 and 2 or more', () => {
    expect(characterCount(0)).toBe('0 caracteres');
    expect(characterCount(2)).toBe('2 caracteres');
    expect(characterCount(10)).toBe('10 caracteres');
  });

  it('builds the minimum length message and hint', () => {
    expect(minLengthMessage('El motivo', 1)).toBe('El motivo debe tener al menos 1 carácter');
    expect(minLengthMessage('El motivo', 10)).toBe('El motivo debe tener al menos 10 caracteres');
    expect(minLengthHint(1)).toBe('Mínimo 1 carácter');
    expect(minLengthHint(10)).toBe('Mínimo 10 caracteres');
  });
});
