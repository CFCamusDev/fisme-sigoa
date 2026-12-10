import { describe, expect, it } from 'vitest';
import {
  IMPROVEMENT_PLAN_MAX_ACTIONS,
  IMPROVEMENT_PLAN_PAGE_SIZE_MAX,
  createImprovementPlanRequestSchema,
  improvementPlanSchema,
  listImprovementPlansQuerySchema,
  submitImprovementPlanRequestSchema,
} from './improvement-plans.js';

describe('createImprovementPlanRequestSchema (HU-065)', () => {
  it('accepts a valid year and a single action', () => {
    expect(
      createImprovementPlanRequestSchema.safeParse({ year: 2027, actionIds: ['action-1'] }).success,
    ).toBe(true);
  });

  it('rejects out-of-range years, empty or oversized action lists, duplicates and unknown fields', () => {
    const tooManyActions = Array.from(
      { length: IMPROVEMENT_PLAN_MAX_ACTIONS + 1 },
      (_, idx) => `action-${idx}`,
    );
    const invalidCases = [
      {},
      { year: 1999, actionIds: ['action-1'] },
      { year: 2101, actionIds: ['action-1'] },
      { year: 2027.5, actionIds: ['action-1'] },
      { year: 2027, actionIds: [] },
      { year: 2027, actionIds: tooManyActions },
      { year: 2027, actionIds: ['action-1', 'action-1'] },
      { year: 2027, actionIds: ['action-1'], programId: 'prog-1' },
    ];
    for (const payload of invalidCases) {
      expect(createImprovementPlanRequestSchema.safeParse(payload).success).toBe(false);
    }
  });
});

describe('submitImprovementPlanRequestSchema (HU-065)', () => {
  it('accepts a valid resolutionId and rejects empty or unknown fields', () => {
    expect(submitImprovementPlanRequestSchema.safeParse({ resolutionId: 'res-1' }).success).toBe(
      true,
    );
    expect(submitImprovementPlanRequestSchema.safeParse({ resolutionId: '  ' }).success).toBe(
      false,
    );
    expect(
      submitImprovementPlanRequestSchema.safeParse({ resolutionId: 'res-1', extra: 1 }).success,
    ).toBe(false);
  });
});

describe('listImprovementPlansQuerySchema and improvementPlanSchema (HU-065)', () => {
  it('applies defaults and rejects oversized pageSize or unknown fields', () => {
    expect(listImprovementPlansQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(
      listImprovementPlansQuerySchema.safeParse({ pageSize: IMPROVEMENT_PLAN_PAGE_SIZE_MAX + 1 })
        .success,
    ).toBe(false);
    expect(listImprovementPlansQuerySchema.safeParse({ sort: 'desc' }).success).toBe(false);
  });

  it('validates a plan DTO with nullable dates and resolutionId', () => {
    expect(
      improvementPlanSchema.safeParse({
        id: 'plan-1',
        programId: 'prog-1',
        year: 2027,
        status: 'DRAFT',
        resolutionId: null,
        submittedAt: null,
        approvedAt: null,
        actionCount: 2,
        createdAt: '2027-04-01T10:00:00.000Z',
      }).success,
    ).toBe(true);
  });
});
