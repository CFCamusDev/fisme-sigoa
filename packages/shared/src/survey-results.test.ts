import { describe, expect, it } from 'vitest';
import { surveyResultsQuerySchema, surveyResultsResponseSchema } from './survey-results.js';

const valid = {
  surveyId: 'survey-1',
  surveyStatus: 'CLOSED',
  isFinal: true,
  calculatedAt: '2026-12-02T10:00:00.000Z',
  totalRespondents: 8,
  minRequired: 3,
  minimumReached: true,
  parametersSnapshot: { minParticipation: 3, answered: 8 },
  items: [
    {
      questionId: 'q1',
      sectionId: 's1',
      sectionTitle: 'Proceso',
      kind: 'OE',
      code: 'OEP1',
      statement: 'Enunciado',
      answered: 8,
      unanswered: 0,
      hasResponses: true,
      levels: [
        {
          scaleLevelId: 'l1',
          label: 'Se evidencia totalmente',
          value: 4,
          count: 4,
          percentage: 50,
        },
      ],
    },
  ],
  openAnswers: [
    { questionId: 'q9', sectionTitle: 'Abiertas', questionText: '¿Algo?', answers: ['a'] },
  ],
};

describe('survey results contract (HU-040, T-040-03)', () => {
  it('accepts a complete response and one without respondents or catalog code', () => {
    expect(surveyResultsResponseSchema.safeParse(valid).success).toBe(true);
    expect(
      surveyResultsResponseSchema.safeParse({
        ...valid,
        totalRespondents: 0,
        minimumReached: false,
        parametersSnapshot: { minParticipation: 3, answered: 0 },
        items: [{ ...valid.items[0], code: null, answered: 0, unanswered: 0, hasResponses: false }],
        openAnswers: [],
      }).success,
    ).toBe(true);
  });

  it('rejects percentages out of range, negative counts and unknown fields', () => {
    const level = valid.items[0]!.levels[0]!;
    const withLevel = (patch: object) => ({
      ...valid,
      items: [{ ...valid.items[0], levels: [{ ...level, ...patch }] }],
    });
    expect(surveyResultsResponseSchema.safeParse(withLevel({ percentage: 101 })).success).toBe(
      false,
    );
    expect(surveyResultsResponseSchema.safeParse(withLevel({ count: -1 })).success).toBe(false);
    expect(surveyResultsResponseSchema.safeParse({ ...valid, extra: 1 }).success).toBe(false);
    expect(
      surveyResultsResponseSchema.safeParse({ ...valid, surveyStatus: 'DRAFTY' }).success,
    ).toBe(false);
  });

  it('accepts only an empty query', () => {
    expect(surveyResultsQuerySchema.safeParse({}).success).toBe(true);
    expect(surveyResultsQuerySchema.safeParse({ page: '1' }).success).toBe(false);
  });
});
