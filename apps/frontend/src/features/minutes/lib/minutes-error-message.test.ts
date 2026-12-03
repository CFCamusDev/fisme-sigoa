import { describe, expect, it } from 'vitest';
import { getMinutesErrorMessage } from './minutes-error-message';

describe('getMinutesErrorMessage (HU-042)', () => {
  it('explains a missing permission', () => {
    expect(getMinutesErrorMessage({ status: 403 })).toBe(
      'No tienes permiso para consultar, generar o editar actas.',
    );
  });

  it('prefers the server message on a conflict', () => {
    expect(getMinutesErrorMessage({ status: 409, message: 'La sesión ya tiene un acta.' })).toBe(
      'La sesión ya tiene un acta.',
    );
  });

  it('falls back to a default for a conflict without message', () => {
    expect(getMinutesErrorMessage({ status: 409 })).toContain('No se puede generar el acta');
  });

  it('hides server details on 5xx', () => {
    expect(getMinutesErrorMessage({ status: 500, message: 'stack interno' })).toContain(
      'problema del servidor',
    );
  });

  it('uses a generic message for unknown errors', () => {
    expect(getMinutesErrorMessage(null)).toContain('No se pudo completar la operación');
    expect(getMinutesErrorMessage({})).toContain('No se pudo completar la operación');
  });
});
