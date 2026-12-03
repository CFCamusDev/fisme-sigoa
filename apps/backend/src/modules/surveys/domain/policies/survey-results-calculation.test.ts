import { describe, expect, it } from 'vitest';
import { calculateSurveyResults, levelPercentage } from './survey-results-calculation.js';
import { buildQuestion, buildResultsData } from './survey-results-test-data.js';

describe('calculateSurveyResults (HU-040, T-040-09)', () => {
  it('computes percentages per level', () => {
    const result = calculateSurveyResults(
      buildResultsData({
        totalRespondents: 4,
        levelCounts: [
          { questionId: 'q-oep1', scaleLevelId: 'lvl-4', count: 1 },
          { questionId: 'q-oep1', scaleLevelId: 'lvl-3', count: 3 },
        ],
      }),
    );

    const levels = result.items[0]!.levels;
    expect(levels.map((level) => level.percentage)).toEqual([25, 75, 0, 0]);
    expect(result.items[0]!.answered).toBe(4);
  });

  it('returns every scale level including zero counts, ordered by the scale', () => {
    const result = calculateSurveyResults(
      buildResultsData({
        questions: [
          buildQuestion({
            levels: [
              { id: 'b', label: 'B', value: 1, order: 2 },
              { id: 'a', label: 'A', value: 2, order: 1 },
            ],
          }),
        ],
      }),
    );

    expect(result.items[0]!.levels.map((level) => [level.scaleLevelId, level.count])).toEqual([
      ['a', 0],
      ['b', 0],
    ]);
  });

  it('reports unanswered when an item was skipped', () => {
    const result = calculateSurveyResults(
      buildResultsData({
        totalRespondents: 8,
        levelCounts: [{ questionId: 'q-oep1', scaleLevelId: 'lvl-4', count: 6 }],
      }),
    );

    expect(result.items[0]).toMatchObject({ answered: 6, unanswered: 2, hasResponses: true });
  });

  it('returns zero percent when there are no respondents', () => {
    const result = calculateSurveyResults(buildResultsData({ totalRespondents: 0 }));

    expect(result.items[0]).toMatchObject({ answered: 0, unanswered: 0, hasResponses: false });
    expect(result.items[0]!.levels.every((level) => level.percentage === 0)).toBe(true);
    expect(levelPercentage(3, 0)).toBe(0);
  });

  it('rounds the percentage to two decimals', () => {
    expect(levelPercentage(1, 3)).toBe(33.33);
    expect(levelPercentage(2, 3)).toBe(66.67);
    expect(levelPercentage(3, 3)).toBe(100);
  });

  it('groups open answers by question without respondent identity', () => {
    const result = calculateSurveyResults(
      buildResultsData({
        questions: [
          buildQuestion({ id: 'open-1', type: 'OPEN', code: null, order: 2, levels: [] }),
          buildQuestion({ id: 'open-2', type: 'OPEN', code: null, order: 3, levels: [] }),
        ],
        openAnswers: [
          { questionId: 'open-2', text: 'Segunda' },
          { questionId: 'open-1', text: '  Primera  ' },
          { questionId: 'open-1', text: 'Otra' },
          { questionId: 'open-1', text: '   ' },
        ],
      }),
    );

    expect(result.openAnswers).toEqual([
      {
        questionId: 'open-1',
        sectionTitle: 'Revisión OE 2026',
        questionText: 'Enunciado del objetivo',
        answers: ['Primera', 'Otra'],
      },
      {
        questionId: 'open-2',
        sectionTitle: 'Revisión OE 2026',
        questionText: 'Enunciado del objetivo',
        answers: ['Segunda'],
      },
    ]);
    expect(JSON.stringify(result.openAnswers)).not.toMatch(/respondent|dni|name/i);
  });

  it('ignores respondent and declaration questions', () => {
    const result = calculateSurveyResults(
      buildResultsData({
        questions: [
          buildQuestion({ id: 'r1', type: 'RESPONDENT_NAME', levels: [] }),
          buildQuestion({ id: 'r2', type: 'RESPONDENT_DNI', levels: [] }),
          buildQuestion({ id: 'd1', type: 'DECLARATION', levels: [] }),
        ],
        openAnswers: [{ questionId: 'r1', text: 'Nombre ficticio' }],
      }),
    );

    expect(result).toEqual({ items: [], openAnswers: [] });
  });

  it('orders items by section and question order and keeps a null code', () => {
    const result = calculateSurveyResults(
      buildResultsData({
        questions: [
          buildQuestion({ id: 'b', sectionOrder: 3, order: 1, code: null, type: 'AG' }),
          buildQuestion({ id: 'a', sectionOrder: 2, order: 2 }),
          buildQuestion({ id: 'c', sectionOrder: 2, order: 1 }),
        ],
      }),
    );

    expect(result.items.map((item) => item.questionId)).toEqual(['c', 'a', 'b']);
    expect(result.items[2]).toMatchObject({ kind: 'AG', code: null });
  });
});
