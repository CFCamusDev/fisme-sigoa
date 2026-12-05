import { describe, expect, it } from 'vitest';
import type { StudyPlan } from '../entities/study-plan.js';
import { StudyPlanAlreadyExistsError } from '../errors/study-plan-already-exists-error.js';
import {
  assertUniquePlan,
  planPromotion,
  resolveRegistrationStatus,
} from './study-plan-currency.js';

function makeStudyPlan(overrides: Partial<StudyPlan> = {}): StudyPlan {
  return {
    id: overrides.id ?? 'sp-1',
    programId: overrides.programId ?? 'prog-1',
    curriculumNumber: overrides.curriculumNumber ?? 4,
    version: overrides.version ?? 1,
    status: overrides.status ?? 'CURRENT',
    createdBy: overrides.createdBy ?? 'user-1',
    createdAt: overrides.createdAt ?? new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: overrides.updatedAt ?? new Date('2026-01-01T00:00:00.000Z'),
  };
}

describe('study-plan-currency', () => {
  it('makes the first plan of a program current', () => {
    const result = resolveRegistrationStatus({
      makeCurrent: false,
      existing: [],
    });

    expect(result).toEqual({
      status: 'CURRENT',
      demote: null,
    });
  });

  it('makes the new plan current and demotes the previous one', () => {
    const previousCurrent = makeStudyPlan({ id: 'sp-1', status: 'CURRENT' });
    const olderHistorical = makeStudyPlan({
      id: 'sp-0',
      curriculumNumber: 3,
      status: 'HISTORICAL',
    });

    const result = resolveRegistrationStatus({
      makeCurrent: true,
      existing: [olderHistorical, previousCurrent],
    });

    expect(result).toEqual({
      status: 'CURRENT',
      demote: previousCurrent,
    });
  });

  it('creates a historical plan when makeCurrent is false', () => {
    const previousCurrent = makeStudyPlan({ id: 'sp-1', status: 'CURRENT' });

    const result = resolveRegistrationStatus({
      makeCurrent: false,
      existing: [previousCurrent],
    });

    expect(result).toEqual({
      status: 'HISTORICAL',
      demote: null,
    });
  });

  it('rejects a duplicated number and version', () => {
    const existing = [
      makeStudyPlan({ id: 'sp-1', curriculumNumber: 4, version: 1 }),
      makeStudyPlan({ id: 'sp-2', curriculumNumber: 4, version: 2, status: 'HISTORICAL' }),
    ];

    expect(() =>
      assertUniquePlan({
        curriculumNumber: 4,
        version: 2,
        existing,
      }),
    ).toThrow(StudyPlanAlreadyExistsError);

    expect(() =>
      assertUniquePlan({
        curriculumNumber: 4,
        version: 3,
        existing,
      }),
    ).not.toThrow();
  });

  it('returns no change when the target is already current', () => {
    const currentPlan = makeStudyPlan({ id: 'sp-1', status: 'CURRENT' });

    const result = planPromotion({
      target: currentPlan,
      existing: [currentPlan],
    });

    expect(result).toEqual({
      promote: null,
      demote: null,
    });
  });

  it('demotes the previous current plan', () => {
    const currentPlan = makeStudyPlan({ id: 'sp-1', curriculumNumber: 4, status: 'CURRENT' });
    const targetPlan = makeStudyPlan({ id: 'sp-2', curriculumNumber: 5, status: 'HISTORICAL' });

    const result = planPromotion({
      target: targetPlan,
      existing: [currentPlan, targetPlan],
    });

    expect(result).toEqual({
      promote: targetPlan,
      demote: currentPlan,
    });
  });
});
