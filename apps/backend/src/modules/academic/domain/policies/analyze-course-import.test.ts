import { describe, expect, it } from 'vitest';
import { analyzeCourseImport } from './analyze-course-import.js';

describe('analyzeCourseImport', () => {
  it('classifies valid rows and reports row errors', () => {
    const result = analyzeCourseImport({
      rows: [
        {
          rowNumber: 2,
          cycle: '1',
          code: ' si-101 ',
          name: 'Algoritmos',
          credits: '4',
        },
        {
          rowNumber: 3,
          cycle: '15',
          code: 'SI-102',
          name: 'Redes',
          credits: '3',
        },
      ],
      existingCodes: [],
    });

    expect(result.validCount).toBe(1);
    expect(result.invalidCount).toBe(1);
    expect(result.validCourses).toEqual([
      {
        rowNumber: 2,
        cycle: 1,
        code: 'SI-101',
        name: 'Algoritmos',
        credits: 4,
      },
    ]);
    expect(result.rows[1]).toMatchObject({
      rowNumber: 3,
      status: 'INVALID',
      cycle: 15,
      code: 'SI-102',
      name: 'Redes',
      credits: 3,
    });
    expect(result.rows[1]?.errors.length).toBeGreaterThan(0);
  });

  it('marks the second appearance of a code as invalid', () => {
    const result = analyzeCourseImport({
      rows: [
        { rowNumber: 2, cycle: '1', code: 'SI-101', name: 'Algoritmos', credits: '4' },
        { rowNumber: 3, cycle: '2', code: 'si-101', name: 'Otro Curso', credits: '3' },
      ],
      existingCodes: [],
    });

    expect(result.validCount).toBe(1);
    expect(result.invalidCount).toBe(1);
    expect(result.rows[0]?.status).toBe('VALID');
    expect(result.rows[1]?.status).toBe('INVALID');
    expect(result.rows[1]?.errors).toContain('El código SI-101 está repetido en el archivo.');
  });

  it('marks a code already in the plan as invalid', () => {
    const result = analyzeCourseImport({
      rows: [{ rowNumber: 2, cycle: '1', code: 'si-101', name: 'Algoritmos', credits: '4' }],
      existingCodes: ['SI-101'],
    });

    expect(result.validCount).toBe(0);
    expect(result.invalidCount).toBe(1);
    expect(result.rows[0]?.status).toBe('INVALID');
    expect(result.rows[0]?.errors).toContain(
      'El código SI-101 ya existe en este plan de estudios.',
    );
  });

  it('reports every error of a row', () => {
    const result = analyzeCourseImport({
      rows: [
        {
          rowNumber: 2,
          cycle: 'abc',
          code: 'INVALID CODE!',
          name: '',
          credits: '3.5',
        },
      ],
      existingCodes: [],
    });

    expect(result.invalidCount).toBe(1);
    expect(result.rows[0]?.cycle).toBeNull();
    expect(result.rows[0]?.credits).toBeNull();
    expect(result.rows[0]?.errors.length).toBeGreaterThanOrEqual(4);
  });

  it('reports empty cells as row errors without failing', () => {
    const result = analyzeCourseImport({
      rows: [
        {
          rowNumber: 2,
          cycle: null,
          code: null,
          name: 'Curso sin datos completos',
          credits: null,
        },
      ],
      existingCodes: [],
    });

    expect(result.validCount).toBe(0);
    expect(result.invalidCount).toBe(1);
    expect(result.rows[0]).toEqual({
      rowNumber: 2,
      status: 'INVALID',
      cycle: null,
      code: null,
      name: 'Curso sin datos completos',
      credits: null,
      errors: [
        'Indica el ciclo del curso',
        'Indica el código del curso',
        'Indica los créditos del curso',
      ],
    });
  });
});
