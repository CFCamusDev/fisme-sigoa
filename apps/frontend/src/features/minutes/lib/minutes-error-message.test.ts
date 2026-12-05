import { describe, expect, it } from 'vitest';
import { getMinutesErrorMessage } from './minutes-error-message';

describe('getMinutesErrorMessage (HU-093, INC-5)', () => {
  it('explains an unavailable evidence storage on 503', () => {
    expect(getMinutesErrorMessage({ status: 503 })).toBe(
      'No se pudieron recuperar las imágenes de las evidencias. Intenta nuevamente en unos momentos.',
    );
  });

  it('explains an integrity failure on 502', () => {
    expect(getMinutesErrorMessage({ status: 502 })).toBe(
      'Una evidencia fotográfica no superó la verificación de integridad. Avisa a soporte.',
    );
  });

  it('hides internal details on 500', () => {
    expect(getMinutesErrorMessage({ status: 500, message: 'stack trace interno' })).toBe(
      'No se pudo completar la operación por un problema del servidor. Intenta de nuevo en unos minutos.',
    );
  });
});
