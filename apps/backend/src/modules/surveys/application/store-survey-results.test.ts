import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { Survey } from '../domain/entities/survey.js';
import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import { buildQuestion, buildResultsData } from '../domain/policies/survey-results-test-data.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import type { SurveyResultsDataReader } from '../domain/ports/survey-results-data-reader.js';
import type { SurveyResultsRepository } from '../domain/ports/survey-results-repository.js';
import { StoreSurveyResultsCalculator } from './store-survey-results.js';

describe('StoreSurveyResultsCalculator (HU-040, T-040-13)', () => {
  const NOW = new Date('2026-12-02T15:00:00.000Z');
  let surveyRepository: MockProxy<SurveyRepository>;
  let dataReader: MockProxy<SurveyResultsDataReader>;
  let resultsRepository: MockProxy<SurveyResultsRepository>;
  let calculator: StoreSurveyResultsCalculator;

  beforeEach(() => {
    surveyRepository = mock<SurveyRepository>();
    dataReader = mock<SurveyResultsDataReader>();
    resultsRepository = mock<SurveyResultsRepository>();
    surveyRepository.findById.mockResolvedValue({
      id: 'survey-1',
      minParticipation: 3,
      status: 'CLOSED',
    } as Survey);
    dataReader.read.mockResolvedValue(
      buildResultsData({
        totalRespondents: 8,
        questions: [
          buildQuestion({ id: 'q-oep1' }),
          buildQuestion({ id: 'open-1', type: 'OPEN', code: null, levels: [] }),
        ],
        levelCounts: [{ questionId: 'q-oep1', scaleLevelId: 'lvl-4', count: 4 }],
      }),
    );
    calculator = new StoreSurveyResultsCalculator({
      surveyRepository,
      dataReader,
      resultsRepository,
      clock: () => NOW,
    });
  });

  it('stores the results with the parameters snapshot and returns the summary', async () => {
    const summary = await calculator.calculate('survey-1', 'actor-1');

    expect(summary).toEqual({ respondents: 8, items: 1, openQuestions: 1 });
    expect(resultsRepository.save).toHaveBeenCalledTimes(1);
    const saved = resultsRepository.save.mock.calls[0]![0];
    expect(saved).toMatchObject({
      surveyId: 'survey-1',
      totalRespondents: 8,
      parametersSnapshot: { minParticipation: 3, answered: 8 },
      calculatedBy: 'actor-1',
      calculatedAt: NOW,
    });
    expect(saved.payload.items[0]!.levels[0]).toMatchObject({ count: 4, percentage: 50 });
  });

  it('fails when the survey does not exist and stores nothing', async () => {
    surveyRepository.findById.mockResolvedValue(null);

    await expect(calculator.calculate('x', 'actor-1')).rejects.toBeInstanceOf(SurveyNotFoundError);
    expect(resultsRepository.save).not.toHaveBeenCalled();
  });
});
