import { describe, expect, it } from 'vitest';
import { dashboardQuerySchema, dashboardResponseSchema } from './dashboard.js';

const globalResponse = {
  scope: 'GLOBAL',
  generatedAt: '2026-12-10T10:00:00.000Z',
  semester: { code: '2026-II' },
  upcomingDays: 14,
  executionsByStatus: [{ status: 'IN_PROGRESS', count: 2 }],
  activities: {
    overdue: 1,
    upcoming: 1,
    items: [
      {
        id: 'a1',
        executionId: 'e1',
        executionName: 'Medición anual',
        number: 1,
        activity: 'Revisar',
        responsible: 'Comité',
        endDate: '2026-12-01',
        kind: 'OVERDUE',
      },
    ],
  },
  surveyParticipation: [
    {
      surveyId: 's1',
      title: 'Encuesta',
      status: 'PUBLISHED',
      invited: 10,
      answered: 4,
      percentage: 40,
    },
  ],
  attributeAchievement: [
    {
      attributeId: 'g1',
      code: 'AG-C01',
      name: 'Conocimientos',
      combinedAchievement: 72.5,
      target: 70,
      meetsTarget: true,
      incomplete: false,
    },
  ],
  improvementActionsByStatus: [{ status: 'IDENTIFIED', count: 3 }],
  myCourses: null,
};

describe('dashboard contract (HU-069, T-069-05)', () => {
  it('applies the default upcoming window and accepts a semester code', () => {
    expect(dashboardQuerySchema.parse({})).toEqual({ upcomingDays: 14 });
    expect(dashboardQuerySchema.parse({ semester: '2026-II', upcomingDays: '30' })).toEqual({
      semester: '2026-II',
      upcomingDays: 30,
    });
  });

  it.each([{ upcomingDays: '0' }, { upcomingDays: '91' }, { upcomingDays: '1.5' }])(
    'rejects an out of range upcoming window %o',
    (query) => {
      expect(dashboardQuerySchema.safeParse(query).success).toBe(false);
    },
  );

  it('rejects an invalid semester, an oversized text and unknown fields', () => {
    expect(dashboardQuerySchema.safeParse({ semester: 'x'.repeat(40) }).success).toBe(false);
    expect(dashboardQuerySchema.safeParse({ semester: '2026-III' }).success).toBe(false);
    expect(dashboardQuerySchema.safeParse({ page: '1' }).success).toBe(false);
  });

  it('accepts a complete global response', () => {
    expect(dashboardResponseSchema.safeParse(globalResponse).success).toBe(true);
  });

  it('accepts an own scope response with the global sections omitted', () => {
    const own = {
      ...globalResponse,
      scope: 'OWN',
      executionsByStatus: null,
      activities: null,
      surveyParticipation: null,
      attributeAchievement: null,
      myCourses: {
        offeringCount: 2,
        measurementsByStatus: [{ status: 'IN_PROGRESS', count: 1 }],
      },
    };
    expect(dashboardResponseSchema.safeParse(own).success).toBe(true);
  });

  it('accepts an empty response without a semester', () => {
    const empty = {
      ...globalResponse,
      semester: null,
      executionsByStatus: [],
      activities: { overdue: 0, upcoming: 0, items: [] },
      surveyParticipation: [],
      attributeAchievement: [],
      improvementActionsByStatus: [],
    };
    expect(dashboardResponseSchema.safeParse(empty).success).toBe(true);
  });

  it('rejects percentages outside 0 to 100 and unknown fields', () => {
    const bad = structuredClone(globalResponse);
    bad.surveyParticipation[0]!.percentage = 101;
    expect(dashboardResponseSchema.safeParse(bad).success).toBe(false);
    expect(dashboardResponseSchema.safeParse({ ...globalResponse, extra: 1 }).success).toBe(false);
  });
});
