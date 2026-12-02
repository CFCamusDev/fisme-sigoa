import { describe, expect, it } from 'vitest';
import { calculateSurveyResults } from './survey-results-calculation.js';
import { buildQuestion, buildResultsData } from './survey-results-test-data.js';

/**
 * Real case D15 (RN-053): 8 respondents, 4 answered «Se evidencia totalmente» for OEP1,
 * verified as 50 % in D12.
 */
describe('survey results of the real case D15 (HU-040, T-040-08)', () => {
  it('computes 50 percent for 4 of 8 totalmente answers on OEP1 (D15 case)', () => {
    const result = calculateSurveyResults(
      buildResultsData({
        totalRespondents: 8,
        questions: [buildQuestion({ id: 'q-oep1', code: 'OEP1' })],
        levelCounts: [
          { questionId: 'q-oep1', scaleLevelId: 'lvl-4', count: 4 },
          { questionId: 'q-oep1', scaleLevelId: 'lvl-3', count: 3 },
          { questionId: 'q-oep1', scaleLevelId: 'lvl-2', count: 1 },
        ],
      }),
    );

    const oep1 = result.items.find((item) => item.code === 'OEP1')!;
    const totalmente = oep1.levels.find((level) => level.label === 'Se evidencia totalmente')!;

    expect(totalmente).toMatchObject({ count: 4, percentage: 50 });
    expect(oep1.levels.map((level) => level.percentage)).toEqual([50, 37.5, 12.5, 0]);
    expect(oep1.unanswered).toBe(0);
  });
});
