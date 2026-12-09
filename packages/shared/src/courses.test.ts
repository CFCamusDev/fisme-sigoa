import { describe, expect, it } from 'vitest';
import {
  COURSE_CODE_MAX,
  COURSE_CYCLE_MAX,
  COURSE_LIST_PAGE_SIZE_DEFAULT,
  COURSE_LIST_PAGE_SIZE_MAX,
  COURSE_NAME_MAX,
  courseImportQuerySchema,
  courseListQuerySchema,
  importCoursesResponseSchema,
  registerCourseRequestSchema,
} from './courses.js';

describe('courses schemas', () => {
  it('accepts a valid course', () => {
    const parsed = registerCourseRequestSchema.parse({
      cycle: 1,
      code: 'SI-101',
      name: 'Algoritmos y Estructura de Datos',
      credits: 4,
    });

    expect(parsed).toEqual({
      cycle: 1,
      code: 'SI-101',
      name: 'Algoritmos y Estructura de Datos',
      credits: 4,
    });
  });

  it('rejects unknown fields', () => {
    expect(() =>
      registerCourseRequestSchema.parse({
        cycle: 1,
        code: 'SI-101',
        name: 'Algoritmos',
        credits: 4,
        extra: 'unexpected',
      }),
    ).toThrow();

    expect(() =>
      courseImportQuerySchema.parse({
        mode: 'preview',
        extra: true,
      }),
    ).toThrow();
  });

  it('rejects a cycle out of range', () => {
    expect(() =>
      registerCourseRequestSchema.parse({
        cycle: 0,
        code: 'SI-101',
        name: 'Algoritmos',
        credits: 4,
      }),
    ).toThrow();

    expect(() =>
      registerCourseRequestSchema.parse({
        cycle: COURSE_CYCLE_MAX + 1,
        code: 'SI-101',
        name: 'Algoritmos',
        credits: 4,
      }),
    ).toThrow();
  });

  it('rejects non-integer credits', () => {
    expect(() =>
      registerCourseRequestSchema.parse({
        cycle: 2,
        code: 'SI-101',
        name: 'Algoritmos',
        credits: 3.5,
      }),
    ).toThrow();
  });

  it('rejects a long code and name', () => {
    expect(() =>
      registerCourseRequestSchema.parse({
        cycle: 2,
        code: 'A'.repeat(COURSE_CODE_MAX + 1),
        name: 'Algoritmos',
        credits: 4,
      }),
    ).toThrow();

    expect(() =>
      registerCourseRequestSchema.parse({
        cycle: 2,
        code: 'SI-101',
        name: 'N'.repeat(COURSE_NAME_MAX + 1),
        credits: 4,
      }),
    ).toThrow();
  });

  it('requires the import mode', () => {
    expect(() => courseImportQuerySchema.parse({})).toThrow();
    expect(courseImportQuerySchema.parse({ mode: 'preview' })).toEqual({ mode: 'preview' });
    expect(courseImportQuerySchema.parse({ mode: 'confirm' })).toEqual({ mode: 'confirm' });
  });

  it('bounds the list query', () => {
    expect(courseListQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: COURSE_LIST_PAGE_SIZE_DEFAULT,
    });

    expect(() =>
      courseListQuerySchema.parse({
        page: 0,
        pageSize: 10,
      }),
    ).toThrow();

    expect(() =>
      courseListQuerySchema.parse({
        page: 1,
        pageSize: COURSE_LIST_PAGE_SIZE_MAX + 1,
      }),
    ).toThrow();
  });

  it('parses an import preview with null cells', () => {
    const parsed = importCoursesResponseSchema.parse({
      mode: 'preview',
      rows: [
        {
          rowNumber: 2,
          status: 'INVALID',
          cycle: null,
          code: null,
          name: 'Curso sin ciclo',
          credits: null,
          errors: ['Indica el ciclo del curso', 'Indica el código del curso'],
        },
      ],
      validCount: 0,
      invalidCount: 1,
      importedCount: 0,
    });

    expect(parsed.rows[0]?.cycle).toBeNull();
    expect(parsed.importedCount).toBe(0);
  });
});
