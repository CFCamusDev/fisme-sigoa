import { describe, expect, it } from 'vitest';
import {
  copyInstrumentRequestSchema,
  createInstrumentRequestSchema,
  INSTRUMENT_MAX_CRITERIA,
  INSTRUMENT_RUBRIC_MAX_LEVELS,
  instrumentDtoSchema,
  instrumentParamsSchema,
  saveInstrumentCriteriaRequestSchema,
} from './instruments.js';

function makeRubricCriterion(index: number) {
  return {
    description: `Criterio ${index}`,
    levels: [
      { label: 'Excelente', descriptor: 'Sobresaliente', score: 4 },
      { label: 'Bueno', descriptor: 'Adecuado', score: 3 },
      { label: 'Regular', descriptor: 'Básico', score: 2 },
      { label: 'Deficiente', descriptor: 'Insuficiente', score: 1 },
      { label: 'No evidencia', descriptor: 'Sin evidencia', score: 0 },
    ],
  };
}

describe('instruments shared schemas (HU-055, T-055-12)', () => {
  it('accepts a five-criteria rubric', () => {
    const parsed = saveInstrumentCriteriaRequestSchema.parse({
      criteria: Array.from({ length: 5 }, (_, i) => makeRubricCriterion(i + 1)),
    });

    expect(parsed.criteria).toHaveLength(5);
  });

  it('rejects a client-supplied maximum score', () => {
    expect(() =>
      saveInstrumentCriteriaRequestSchema.parse({
        criteria: [makeRubricCriterion(1)],
        maxScore: 20,
      }),
    ).toThrow();

    expect(() =>
      createInstrumentRequestSchema.parse({
        courseOfferingId: 'offering-1',
        type: 'RUBRIC',
        title: 'Rúbrica',
        maxScore: 20,
      }),
    ).toThrow();
  });

  it('rejects unknown fields in every object', () => {
    expect(() => instrumentParamsSchema.parse({ id: 'inst-1', extra: 1 })).toThrow();
    expect(() =>
      copyInstrumentRequestSchema.parse({ courseOfferingId: 'offering-1', extra: true }),
    ).toThrow();
    expect(() =>
      saveInstrumentCriteriaRequestSchema.parse({
        criteria: [
          {
            description: 'Criterio 1',
            extraCriterionField: true,
            levels: [
              { label: 'Sí', score: 2 },
              { label: 'No', score: 0 },
            ],
          },
        ],
      }),
    ).toThrow();
    expect(() =>
      saveInstrumentCriteriaRequestSchema.parse({
        criteria: [
          {
            description: 'Criterio 1',
            levels: [
              { label: 'Sí', score: 2, extraLevelField: 'x' },
              { label: 'No', score: 0 },
            ],
          },
        ],
      }),
    ).toThrow();
  });

  it('rejects more than thirty criteria and more than ten levels', () => {
    expect(() =>
      saveInstrumentCriteriaRequestSchema.parse({
        criteria: Array.from({ length: INSTRUMENT_MAX_CRITERIA + 1 }, (_, i) =>
          makeRubricCriterion(i + 1),
        ),
      }),
    ).toThrow();

    expect(() =>
      saveInstrumentCriteriaRequestSchema.parse({
        criteria: [
          {
            description: 'Criterio con exceso de niveles',
            levels: Array.from({ length: INSTRUMENT_RUBRIC_MAX_LEVELS + 1 }, (_, i) => ({
              label: `Nivel ${i + 1}`,
              descriptor: 'Desc',
              score: i,
            })),
          },
        ],
      }),
    ).toThrow();
  });

  it('rejects a score outside 0 to 100', () => {
    expect(() =>
      saveInstrumentCriteriaRequestSchema.parse({
        criteria: [
          {
            description: 'Criterio',
            levels: [
              { label: 'Alto', score: 101 },
              { label: 'Bajo', score: 0 },
            ],
          },
        ],
      }),
    ).toThrow();

    expect(() =>
      saveInstrumentCriteriaRequestSchema.parse({
        criteria: [
          {
            description: 'Criterio',
            levels: [
              { label: 'Alto', score: 2 },
              { label: 'Bajo', score: -1 },
            ],
          },
        ],
      }),
    ).toThrow();
  });

  it('trims texts and rejects control characters', () => {
    const created = createInstrumentRequestSchema.parse({
      courseOfferingId: '  offering-1  ',
      type: 'RUBRIC',
      title: '  Rúbrica final  ',
    });
    expect(created.courseOfferingId).toBe('offering-1');
    expect(created.title).toBe('Rúbrica final');

    expect(() =>
      createInstrumentRequestSchema.parse({
        courseOfferingId: 'offering-1',
        type: 'RUBRIC',
        title: 'Título\u0007inválido',
      }),
    ).toThrow();
  });

  it('defaults an omitted descriptor to an empty text', () => {
    const parsed = saveInstrumentCriteriaRequestSchema.parse({
      criteria: [
        {
          description: 'Ítem 1',
          levels: [
            { label: 'Sí', score: 2 },
            { label: 'No', score: 0 },
          ],
        },
      ],
    });

    expect(parsed.criteria[0]?.levels[0]?.descriptor).toBe('');
  });

  it('parses a response with null course, example code and source', () => {
    const parsed = instrumentDtoSchema.parse({
      id: 'inst-1',
      courseOfferingId: null,
      exampleCode: null,
      type: 'RUBRIC',
      title: 'Rúbrica',
      version: 1,
      status: 'DRAFT',
      maxScore: 0,
      sourceInstrumentId: null,
      criteria: [],
      createdAt: '2026-12-07T00:00:00.000Z',
      updatedAt: '2026-12-07T00:00:00.000Z',
    });

    expect(parsed.courseOfferingId).toBeNull();
    expect(parsed.exampleCode).toBeNull();
    expect(parsed.sourceInstrumentId).toBeNull();
  });
});
