import { describe, expect, it } from 'vitest';
import {
  stakeholderHistoryParamsSchema,
  stakeholderHistoryQuerySchema,
  stakeholderHistoryResponseSchema,
} from './stakeholder-history.js';

const STAKEHOLDER = {
  id: 'stk-1',
  kind: 'PERSON',
  fullName: 'Maria Lopez',
  dni: '45678912',
  ruc: null,
  email: null,
  mobile: null,
  position: null,
  institution: null,
  sector: null,
  graduationYear: null,
  cycle: null,
  status: 'ACTIVE',
  voidReason: null,
  voidedAt: null,
  voidedBy: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

describe('stakeholder history shared schemas (HU-024, T-024-02)', () => {
  it('accepts a response with nullable optional fields and empty groups', () => {
    const parsed = stakeholderHistoryResponseSchema.parse({
      stakeholder: STAKEHOLDER,
      years: [
        {
          year: 2026,
          lists: [
            {
              listId: 'l1',
              type: 'GRADUATE',
              studyPlanNumber: null,
              version: null,
              position: null,
            },
          ],
          sessions: [],
          surveys: [],
          minutes: [],
        },
      ],
    });

    expect(parsed.years[0]?.lists[0]?.studyPlanNumber).toBeNull();
    expect(
      stakeholderHistoryResponseSchema.parse({ stakeholder: STAKEHOLDER, years: [] }).years,
    ).toEqual([]);
  });

  it('accepts sessions, surveys and minutes of a year', () => {
    const parsed = stakeholderHistoryResponseSchema.parse({
      stakeholder: STAKEHOLDER,
      years: [
        {
          year: 2027,
          lists: [],
          sessions: [
            {
              sessionId: 's1',
              sessionDate: '2027-03-10',
              startTime: '10:00',
              modality: 'VIRTUAL',
              stakeholderType: 'EMPLOYER',
              position: 'Gerente',
            },
          ],
          surveys: [
            {
              surveyId: 'sv1',
              title: 'Encuesta A5',
              sessionId: 's1',
              sessionDate: '2027-03-10',
              submittedAt: '2027-03-11T15:00:00.000Z',
              channel: 'INVITATION',
            },
          ],
          minutes: [
            {
              minutesId: 'm1',
              number: 'AM-EPIS-01/2027',
              sessionId: 's1',
              sessionDate: '2027-03-10',
              status: 'SIGNED',
            },
          ],
        },
      ],
    });

    expect(parsed.years[0]?.minutes).toHaveLength(1);
  });

  it('rejects unknown fields, bad enums and malformed dates', () => {
    const base = { stakeholder: STAKEHOLDER, years: [] };
    expect(stakeholderHistoryResponseSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
    expect(
      stakeholderHistoryResponseSchema.safeParse({
        ...base,
        years: [
          {
            year: 2026,
            lists: [],
            sessions: [
              {
                sessionId: 's1',
                sessionDate: '10/03/2026',
                startTime: '10:00',
                modality: 'VIRTUAL',
                stakeholderType: 'EMPLOYER',
                position: null,
              },
            ],
            surveys: [],
            minutes: [],
          },
        ],
      }).success,
    ).toBe(false);
    expect(
      stakeholderHistoryResponseSchema.safeParse({
        ...base,
        years: [{ year: 2026, lists: [], sessions: [], surveys: [], minutes: [{ status: 'X' }] }],
      }).success,
    ).toBe(false);
  });

  it('bounds the id param and rejects unknown query parameters', () => {
    expect(stakeholderHistoryParamsSchema.safeParse({ id: 'x'.repeat(65) }).success).toBe(false);
    expect(stakeholderHistoryParamsSchema.safeParse({ id: 'abc' }).success).toBe(true);
    expect(stakeholderHistoryQuerySchema.safeParse({}).success).toBe(true);
    expect(stakeholderHistoryQuerySchema.safeParse({ year: '2026' }).success).toBe(false);
  });
});
