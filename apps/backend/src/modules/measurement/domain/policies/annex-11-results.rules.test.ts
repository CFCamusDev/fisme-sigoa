import { describe, expect, it } from 'vitest';
import { Annex11InconsistentRecordError } from '../errors/measurement-errors.js';
import {
  calculateAchievementPercentage,
  calculateAnnex11Results,
  type Annex11StudentInput,
} from './annex-11-results.js';

const TWO_INDICATORS = [
  { indicatorId: 'ind-1', code: 'ID01' },
  { indicatorId: 'ind-2', code: 'ID02' },
];

function student(id: string, first: boolean, second: boolean): Annex11StudentInput {
  return {
    studentId: id,
    status: 'EVALUATED',
    indicators: [
      { indicatorId: 'ind-1', achieved: first },
      { indicatorId: 'ind-2', achieved: second },
    ],
  };
}

const BASE = { indicators: TWO_INDICATORS, threshold: 14, target: 70 };

describe('annex 11 results rules', () => {
  it('returns a null percentage when nobody was evaluated', () => {
    const results = calculateAnnex11Results({
      ...BASE,
      students: [{ studentId: 's1', status: 'NOT_EVALUATED', indicators: [] }],
    });

    expect(results.map((item) => item.percentage)).toEqual([null, null]);
    expect(results.map((item) => item.evaluatedCount)).toEqual([0, 0]);
  });

  it('counts each indicator on its own', () => {
    const results = calculateAnnex11Results({
      ...BASE,
      students: [
        student('s1', true, false),
        student('s2', true, true),
        student('s3', false, false),
      ],
    });

    expect(results.map((item) => item.achievedCount)).toEqual([2, 1]);
    expect(results.map((item) => item.notAchievedCount)).toEqual([1, 2]);
    expect(results.map((item) => item.percentage)).toEqual([66.67, 33.33]);
  });

  it('reports 100 percent when everyone achieved the indicator', () => {
    const results = calculateAnnex11Results({
      ...BASE,
      students: [student('s1', true, true), student('s2', true, true)],
    });

    expect(results.map((item) => item.percentage)).toEqual([100, 100]);
  });

  it('ignores a not evaluated student in every indicator', () => {
    const results = calculateAnnex11Results({
      ...BASE,
      students: [
        student('s1', true, true),
        { studentId: 's2', status: 'NOT_EVALUATED', indicators: [] },
      ],
    });

    expect(results.map((item) => item.evaluatedCount)).toEqual([1, 1]);
  });

  it('rounds half up to two decimals', () => {
    expect(calculateAchievementPercentage(1, 8)).toBe(12.5);
    expect(calculateAchievementPercentage(1, 3)).toBe(33.33);
    expect(calculateAchievementPercentage(2, 3)).toBe(66.67);
    expect(calculateAchievementPercentage(1, 16)).toBe(6.25);
    expect(calculateAchievementPercentage(1, 32)).toBe(3.13);
    expect(calculateAchievementPercentage(0, 5)).toBe(0);
    expect(calculateAchievementPercentage(0, 0)).toBeNull();
  });

  it('rejects a pending record in a reviewed measurement', () => {
    expect(() =>
      calculateAnnex11Results({
        ...BASE,
        students: [{ studentId: 's1', status: 'PENDING', indicators: [] }],
      }),
    ).toThrow(Annex11InconsistentRecordError);
  });

  it('rejects an evaluated student without a result in an indicator', () => {
    expect(() =>
      calculateAnnex11Results({
        ...BASE,
        students: [
          {
            studentId: 's1',
            status: 'EVALUATED',
            indicators: [{ indicatorId: 'ind-1', achieved: null }],
          },
        ],
      }),
    ).toThrow(Annex11InconsistentRecordError);
  });
});
