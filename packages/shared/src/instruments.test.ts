import { describe, expect, it } from 'vitest';
import {
  approveInstrumentRequestSchema,
  copyInstrumentRequestSchema,
  createInstrumentRequestSchema,
  INSTRUMENT_ID_MAX_LENGTH,
  INSTRUMENT_MAX_CRITERIA,
  INSTRUMENT_OBSERVATION_MAX_LENGTH,
  INSTRUMENT_RUBRIC_MAX_LEVELS,
  instrumentDtoSchema,
  instrumentParamsSchema,
  instrumentTransitionResponseSchema,
  observeInstrumentRequestSchema,
  pendingInstrumentsQuerySchema,
  pendingInstrumentsResponseSchema,
  saveInstrumentCriteriaRequestSchema,
  submitInstrumentRequestSchema,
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
    expect(parsed.observation).toBeNull();
  });
});

describe('instrument approval shared schemas (HU-057, T-057-05)', () => {
  it('accepts empty objects for submit and approve requests', () => {
    expect(submitInstrumentRequestSchema.parse({})).toEqual({});
    expect(approveInstrumentRequestSchema.parse({})).toEqual({});
  });

  it('rejects unknown fields in submit, approve and observe requests', () => {
    expect(() => submitInstrumentRequestSchema.parse({ extra: true })).toThrow();
    expect(() => approveInstrumentRequestSchema.parse({ force: true })).toThrow();
    expect(() =>
      observeInstrumentRequestSchema.parse({ comment: 'Ajustar criterio 2', extra: 1 }),
    ).toThrow();
  });

  it('rejects empty or oversized ids in params', () => {
    expect(() => instrumentParamsSchema.parse({ id: '' })).toThrow();
    expect(() => instrumentParamsSchema.parse({ id: '   ' })).toThrow();
    expect(() =>
      instrumentParamsSchema.parse({ id: 'a'.repeat(INSTRUMENT_ID_MAX_LENGTH + 1) }),
    ).toThrow();
  });

  it('trims valid comments and rejects missing, blank, wrong-type or oversized comments', () => {
    const parsed = observeInstrumentRequestSchema.parse({
      comment: '  Revisar el puntaje del criterio 1.  ',
    });
    expect(parsed.comment).toBe('Revisar el puntaje del criterio 1.');

    const maxValid = 'a'.repeat(INSTRUMENT_OBSERVATION_MAX_LENGTH);
    expect(observeInstrumentRequestSchema.parse({ comment: maxValid }).comment).toBe(maxValid);

    expect(() => observeInstrumentRequestSchema.parse({})).toThrow();
    expect(() => observeInstrumentRequestSchema.parse({ comment: '' })).toThrow();
    expect(() => observeInstrumentRequestSchema.parse({ comment: '   ' })).toThrow();
    expect(() => observeInstrumentRequestSchema.parse({ comment: 123 })).toThrow();
    expect(() =>
      observeInstrumentRequestSchema.parse({
        comment: 'a'.repeat(INSTRUMENT_OBSERVATION_MAX_LENGTH + 1),
      }),
    ).toThrow();
  });

  it('parses transition responses with and without observation', () => {
    const returned = instrumentTransitionResponseSchema.parse({
      id: 'inst-1',
      status: 'RETURNED',
      version: 1,
      updatedAt: '2026-12-07T10:00:00.000Z',
      observation: {
        id: 'obs-1',
        comment: 'Precisar los niveles de desempeño.',
        observedAt: '2026-12-07T10:00:00.000Z',
      },
    });
    expect(returned.observation?.comment).toBe('Precisar los niveles de desempeño.');

    const approved = instrumentTransitionResponseSchema.parse({
      id: 'inst-1',
      status: 'APPROVED',
      version: 1,
      updatedAt: '2026-12-07T10:05:00.000Z',
      observation: null,
    });
    expect(approved.observation).toBeNull();
  });

  it('validates pending approval query bounds and rejects unknown query parameters', () => {
    expect(pendingInstrumentsQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 20,
    });
    expect(pendingInstrumentsQuerySchema.parse({ page: '2', pageSize: '50' })).toEqual({
      page: 2,
      pageSize: 50,
    });

    expect(() => pendingInstrumentsQuerySchema.parse({ page: 0 })).toThrow();
    expect(() => pendingInstrumentsQuerySchema.parse({ pageSize: 0 })).toThrow();
    expect(() => pendingInstrumentsQuerySchema.parse({ pageSize: 51 })).toThrow();
    expect(() => pendingInstrumentsQuerySchema.parse({ extra: 'x' })).toThrow();

    const emptyList = pendingInstrumentsResponseSchema.parse({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
    expect(emptyList.items).toEqual([]);
  });
});
