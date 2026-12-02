import { describe, expect, it } from 'vitest';
import {
  surveyParticipationQuerySchema,
  surveyParticipationResponseSchema,
} from './survey-participation.js';

const valid = {
  surveyId: 'survey-1',
  surveyStatus: 'PUBLISHED',
  invited: 10,
  answered: 4,
  pending: 5,
  expired: 1,
  minRequired: 3,
  remainingToMinimum: 0,
  minimumReached: true,
  generatedAt: '2026-12-02T10:00:00.000Z',
};

describe('survey participation contract (HU-039, T-039-02)', () => {
  it('accepts a complete response and one with zero counters', () => {
    expect(surveyParticipationResponseSchema.safeParse(valid).success).toBe(true);
    expect(
      surveyParticipationResponseSchema.safeParse({
        ...valid,
        invited: 0,
        answered: 0,
        pending: 0,
        expired: 0,
        remainingToMinimum: 3,
        minimumReached: false,
      }).success,
    ).toBe(true);
  });

  it('rejects negative or fractional counters', () => {
    expect(surveyParticipationResponseSchema.safeParse({ ...valid, answered: -1 }).success).toBe(
      false,
    );
    expect(surveyParticipationResponseSchema.safeParse({ ...valid, invited: 1.5 }).success).toBe(
      false,
    );
  });

  it('rejects unknown fields and invalid statuses', () => {
    expect(surveyParticipationResponseSchema.safeParse({ ...valid, extra: 1 }).success).toBe(false);
    expect(
      surveyParticipationResponseSchema.safeParse({ ...valid, surveyStatus: 'OPEN' }).success,
    ).toBe(false);
  });
});

describe('survey participation query (HU-039, T-039-03)', () => {
  it('accepts no query and rejects unknown parameters', () => {
    expect(surveyParticipationQuerySchema.safeParse({}).success).toBe(true);
    expect(surveyParticipationQuerySchema.safeParse({ page: '1' }).success).toBe(false);
  });
});
