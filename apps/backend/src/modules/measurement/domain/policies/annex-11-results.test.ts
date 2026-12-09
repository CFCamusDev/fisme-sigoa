import { describe, expect, it } from 'vitest';
import { calculateAnnex11Results, type Annex11StudentInput } from './annex-11-results.js';

const INDICATORS = [{ indicatorId: 'ind-1', code: 'ID01' }];

function evaluatedStudent(index: number, achieved: boolean): Annex11StudentInput {
  return {
    studentId: `student-${index}`,
    status: 'EVALUATED',
    indicators: [{ indicatorId: 'ind-1', achieved }],
  };
}

describe('annex 11 acceptance cases (RN-078, RN-077)', () => {
  it('computes 15 achieved, 5 not achieved, 20 evaluated and 75 percent', () => {
    const students = Array.from({ length: 20 }, (_, index) => evaluatedStudent(index, index < 15));

    const [result] = calculateAnnex11Results({
      indicators: INDICATORS,
      students,
      threshold: 14,
      target: 70,
    });

    expect(result).toMatchObject({
      code: 'ID01',
      achievedCount: 15,
      notAchievedCount: 5,
      evaluatedCount: 20,
      percentage: 75,
      threshold: 14,
      target: 70,
    });
  });

  it('leaves not evaluated students out of the total', () => {
    const students: Annex11StudentInput[] = [
      ...Array.from({ length: 20 }, (_, index) => evaluatedStudent(index, index < 15)),
      { studentId: 'withdrawn-1', status: 'NOT_EVALUATED', indicators: [] },
      { studentId: 'withdrawn-2', status: 'NOT_EVALUATED', indicators: [] },
    ];

    const [result] = calculateAnnex11Results({
      indicators: INDICATORS,
      students,
      threshold: 14,
      target: 70,
    });

    expect(result?.evaluatedCount).toBe(20);
    expect(result?.percentage).toBe(75);
  });
});
