import { describe, expect, it } from 'vitest';
import { formatMinutesFileSize, validateSignedMinutesPdf } from './signed-pdf';

const OK = { name: 'acta.PDF', size: 2048, type: 'application/pdf' };

describe('validateSignedMinutesPdf (HU-045)', () => {
  it('accepts a non empty pdf within the limit', () => {
    expect(validateSignedMinutesPdf(OK)).toBeNull();
    expect(validateSignedMinutesPdf({ ...OK, size: 10_485_760 })).toBeNull();
  });

  it.each([
    ['no file', null, 'Selecciona el PDF firmado del acta.'],
    [
      'an empty file',
      { ...OK, size: 0 },
      'El archivo está vacío. Selecciona el PDF firmado del acta.',
    ],
    ['another mime type', { ...OK, type: 'image/png' }, 'El archivo debe ser un PDF (.pdf).'],
    ['another extension', { ...OK, name: 'acta.docx' }, 'El archivo debe ser un PDF (.pdf).'],
    ['a file above 10 MB', { ...OK, size: 10_485_761 }, 'El PDF no puede pasar de 10 MB.'],
  ])('rejects %s', (_name, file, message) => {
    expect(validateSignedMinutesPdf(file)).toBe(message);
  });
});

describe('formatMinutesFileSize (HU-045)', () => {
  it('formats bytes, kilobytes and megabytes with es-PE decimals', () => {
    expect(formatMinutesFileSize(512)).toBe('512 B');
    expect(formatMinutesFileSize(1536)).toBe('1.5 KB');
    expect(formatMinutesFileSize(3 * 1024 * 1024)).toBe('3 MB');
  });
});
