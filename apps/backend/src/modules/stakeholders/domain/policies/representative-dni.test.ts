import { describe, expect, it } from 'vitest';
import { DuplicateRepresentativeDniError } from '../errors/duplicate-representative-dni-error.js';
import { InvalidStakeholderListDataError } from '../errors/invalid-stakeholder-list-data-error.js';
import {
  assertRepresentativeDni,
  isRepresentativeDniMissing,
  maskRepresentativeDni,
} from './representative-dni.js';

describe('representative-dni domain policy', () => {
  it('normalizes and trims an 8-digit dni for employer lists', () => {
    expect(assertRepresentativeDni('EMPLOYER', '  70000001  ', { required: true })).toBe(
      '70000001',
    );
  });

  it('returns null when optional and blank on employer lists', () => {
    expect(assertRepresentativeDni('EMPLOYER', undefined, { required: false })).toBeNull();
    expect(assertRepresentativeDni('EMPLOYER', null, { required: false })).toBeNull();
    expect(assertRepresentativeDni('EMPLOYER', '   ', { required: false })).toBeNull();
  });

  it('requires dni when required is true on employer lists', () => {
    let caught: unknown;
    try {
      assertRepresentativeDni('EMPLOYER', '   ', { required: true });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(InvalidStakeholderListDataError);
    expect((caught as InvalidStakeholderListDataError).details).toEqual([
      {
        path: 'representativeDni',
        message: 'El DNI del representante es obligatorio para instituciones de Empleadores.',
      },
    ]);
  });

  it.each(['1234567', '123456789', '7000000A', 'abcd1234'])(
    'rejects invalid representative dni "%s"',
    (invalidDni) => {
      let caught: unknown;
      try {
        assertRepresentativeDni('EMPLOYER', invalidDni, { required: true });
      } catch (error) {
        caught = error;
      }

      expect(caught).toBeInstanceOf(InvalidStakeholderListDataError);
      expect((caught as InvalidStakeholderListDataError).details?.[0]?.path).toBe(
        'representativeDni',
      );
    },
  );

  it.each(['ADVISORY_BOARD', 'GRADUATE', 'STUDENT', 'TEACHER'] as const)(
    'rejects representative dni on non-employer list type %s',
    (listType) => {
      expect(() => assertRepresentativeDni(listType, '70000001', { required: false })).toThrow(
        InvalidStakeholderListDataError,
      );

      expect(assertRepresentativeDni(listType, null, { required: false })).toBeNull();
      expect(assertRepresentativeDni(listType, '  ', { required: false })).toBeNull();
    },
  );

  it('flags missing representative dni only for employer lists', () => {
    expect(isRepresentativeDniMissing('EMPLOYER', null)).toBe(true);
    expect(isRepresentativeDniMissing('EMPLOYER', '70000001')).toBe(false);
    expect(isRepresentativeDniMissing('ADVISORY_BOARD', null)).toBe(false);
    expect(isRepresentativeDniMissing('GRADUATE', null)).toBe(false);
    expect(isRepresentativeDniMissing('STUDENT', null)).toBe(false);
    expect(isRepresentativeDniMissing('TEACHER', null)).toBe(false);
  });

  it('masks representative dni keeping only the last two digits', () => {
    expect(maskRepresentativeDni(null)).toBeNull();
    expect(maskRepresentativeDni('70000078')).toBe('******78');
  });

  it('exposes field-level conflict detail on DuplicateRepresentativeDniError', () => {
    const error = new DuplicateRepresentativeDniError();
    expect(error.httpStatus).toBe(409);
    expect(error.details).toEqual([
      {
        path: 'representativeDni',
        message: 'Este DNI ya está registrado para otro miembro de la lista.',
      },
    ]);
  });
});
