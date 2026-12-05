import { describe, expect, it } from 'vitest';
import { getSurveyErrorMessage } from './survey-error-message';

describe('getSurveyErrorMessage (T-034-19)', () => {
  it('maps 400, 403, 404, 409 and server errors to Spanish messages', () => {
    expect(getSurveyErrorMessage({ status: 400, message: 'Título inválido' })).toBe(
      'Título inválido',
    );
    expect(getSurveyErrorMessage({ status: 400 })).toContain('no son válidos');
    expect(getSurveyErrorMessage({ status: 403 })).toContain('No tienes permiso');
    expect(getSurveyErrorMessage({ status: 404, message: 'Sesión no encontrada' })).toBe(
      'Sesión no encontrada',
    );
    expect(
      getSurveyErrorMessage({
        status: 409,
        message: 'Ya existe una encuesta con ese título en la sesión',
      }),
    ).toBe('Ya existe una encuesta con ese título en la sesión');
    expect(getSurveyErrorMessage({ status: 500 })).toContain('problema del servidor');
    expect(getSurveyErrorMessage(null)).toContain('Intenta nuevamente');
  });
});
