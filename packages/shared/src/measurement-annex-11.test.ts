import { describe, expect, it } from 'vitest';
import { MEASUREMENT_ID_MAX_LENGTH } from './course-measurements.js';
import {
  annex11ParamsSchema,
  annex11QuerySchema,
  annex11ResponseSchema,
} from './measurement-annex-11.js';

const validResponse = {
  measurement: { id: 'm-1', status: 'REVIEWED' },
  general: {
    attributeName: 'Análisis de problemas',
    courseName: 'Programación',
    cycleAndCurriculum: 'Ciclo 3 · Currículo 2',
    evidence: 'Rúbrica del trabajo final',
    teacherName: 'Docente de prueba',
    semesterCode: '2026-I',
  },
  threshold: 14,
  goal: 70,
  indicators: [
    {
      indicatorId: 'i-1',
      code: 'ID01',
      achievedCount: 15,
      notAchievedCount: 5,
      evaluatedCount: 20,
      percentage: 75,
    },
  ],
  indirect: null,
  students: [
    {
      number: 1,
      studentId: 's-1',
      code: 'EST-001',
      fullName: 'Estudiante de prueba',
      status: 'EVALUATED',
      notEvaluatedReason: null,
      comment: null,
      scores: [{ indicatorId: 'i-1', normalizedScore: 15.5, achieved: true }],
    },
  ],
};

describe('measurement-annex-11 shared schemas', () => {
  it('accepts the response of a reviewed measurement', () => {
    expect(annex11ResponseSchema.parse(validResponse)).toEqual(validResponse);
  });

  it('accepts incomplete but valid data: no teacher, no evaluated and no indirect row', () => {
    const incomplete = {
      ...validResponse,
      general: { ...validResponse.general, teacherName: null, attributeName: null },
      indicators: [
        {
          indicatorId: 'i-1',
          code: 'ID01',
          achievedCount: 0,
          notAchievedCount: 0,
          evaluatedCount: 0,
          percentage: null,
        },
      ],
      students: [],
    };

    expect(annex11ResponseSchema.parse(incomplete).indicators[0]?.percentage).toBeNull();
  });

  it('rejects unknown fields and out-of-range values', () => {
    expect(() => annex11ResponseSchema.parse({ ...validResponse, extra: true })).toThrow();
    expect(() =>
      annex11ResponseSchema.parse({
        ...validResponse,
        indicators: [{ ...validResponse.indicators[0], percentage: 101 }],
      }),
    ).toThrow();
    expect(() => annex11ResponseSchema.parse({ ...validResponse, goal: 70.5 })).toThrow();
  });

  it('validates the route params and rejects any query', () => {
    expect(annex11ParamsSchema.parse({ id: 'm-1' })).toEqual({ id: 'm-1' });
    expect(() =>
      annex11ParamsSchema.parse({ id: 'x'.repeat(MEASUREMENT_ID_MAX_LENGTH + 1) }),
    ).toThrow();
    expect(() => annex11ParamsSchema.parse({ id: 'a\u0000b' })).toThrow();
    expect(() => annex11ParamsSchema.parse({ id: 'm-1', other: 1 })).toThrow();
    expect(annex11QuerySchema.parse({})).toEqual({});
    expect(() => annex11QuerySchema.parse({ page: '1' })).toThrow();
  });
});
