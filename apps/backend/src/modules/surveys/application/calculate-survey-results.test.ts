import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { Survey } from '../domain/entities/survey.js';
import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import { SurveyResultsNotAvailableError } from '../domain/errors/survey-results-not-available-error.js';
import { buildQuestion, buildResultsData } from '../domain/policies/survey-results-test-data.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import type { SurveyResultsDataReader } from '../domain/ports/survey-results-data-reader.js';
import type { SurveyResultsRepository } from '../domain/ports/survey-results-repository.js';
import { CalculateSurveyResultsUseCase } from './calculate-survey-results.js';

describe('CalculateSurveyResultsUseCase (HU-040, T-040-10, CA1)', () => {
  const NOW = new Date('2026-12-02T15:00:00.000Z');

  let surveyRepository: MockProxy<SurveyRepository>;
  let resultsRepository: MockProxy<SurveyResultsRepository>;
  let dataReader: MockProxy<SurveyResultsDataReader>;
  let permissionChecker: MockProxy<SurveyPermissionChecker>;
  let useCase: CalculateSurveyResultsUseCase;

  function buildSurvey(status: Survey['status']): Survey {
    return {
      id: 'survey-1',
      sessionId: 'sess-1',
      title: 'Encuesta empleadores 2026',
      status,
      minParticipation: 3,
      publishedAt: new Date('2026-12-01T12:00:00.000Z'),
      publishedBy: 'member-1',
      closedAt: null,
      closedBy: null,
      closeReason: null,
      createdBy: 'user-1',
      updatedBy: null,
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
      updatedAt: new Date('2026-12-01T12:00:00.000Z'),
    };
  }

  beforeEach(() => {
    surveyRepository = mock<SurveyRepository>();
    resultsRepository = mock<SurveyResultsRepository>();
    dataReader = mock<SurveyResultsDataReader>();
    permissionChecker = mock<SurveyPermissionChecker>();
    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    surveyRepository.findById.mockResolvedValue(buildSurvey('PUBLISHED'));
    resultsRepository.findBySurvey.mockResolvedValue(null);
    dataReader.read.mockResolvedValue(
      buildResultsData({
        totalRespondents: 8,
        questions: [buildQuestion({ id: 'q-oep1' })],
        levelCounts: [{ questionId: 'q-oep1', scaleLevelId: 'lvl-4', count: 4 }],
      }),
    );
    useCase = new CalculateSurveyResultsUseCase({
      surveyRepository,
      resultsRepository,
      dataReader,
      permissionChecker,
      clock: () => NOW,
    });
  });

  it('denies without encuesta.ver and reads nothing', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('denegado'));

    await expect(
      useCase.execute({ surveyId: 'survey-1', actorId: 'actor-1' }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'encuesta.ver',
      scope: 'GLOBAL',
    });
    expect(surveyRepository.findById).not.toHaveBeenCalled();
  });

  it('throws not found when the survey does not exist', async () => {
    surveyRepository.findById.mockResolvedValue(null);

    await expect(useCase.execute({ surveyId: 'x', actorId: 'actor-1' })).rejects.toBeInstanceOf(
      SurveyNotFoundError,
    );
  });

  it('rejects a draft survey', async () => {
    surveyRepository.findById.mockResolvedValue(buildSurvey('DRAFT'));

    await expect(
      useCase.execute({ surveyId: 'survey-1', actorId: 'actor-1' }),
    ).rejects.toBeInstanceOf(SurveyResultsNotAvailableError);
    expect(dataReader.read).not.toHaveBeenCalled();
  });

  it('calculates a preview for a published survey without storing it', async () => {
    const result = await useCase.execute({ surveyId: 'survey-1', actorId: 'actor-1' });

    expect(result).toMatchObject({
      surveyId: 'survey-1',
      surveyStatus: 'PUBLISHED',
      isFinal: false,
      calculatedAt: NOW.toISOString(),
      totalRespondents: 8,
      minRequired: 3,
      minimumReached: true,
      parametersSnapshot: { minParticipation: 3, answered: 8 },
    });
    expect(result.items[0]!.levels[0]).toMatchObject({ count: 4, percentage: 50 });
    expect(resultsRepository.save).not.toHaveBeenCalled();
    expect(resultsRepository.findBySurvey).not.toHaveBeenCalled();
  });

  it('returns the stored result of a closed survey without reading the answers', async () => {
    surveyRepository.findById.mockResolvedValue(buildSurvey('CLOSED'));
    resultsRepository.findBySurvey.mockResolvedValue({
      surveyId: 'survey-1',
      totalRespondents: 2,
      payload: { items: [], openAnswers: [] },
      parametersSnapshot: { minParticipation: 3, answered: 2 },
      calculatedBy: 'actor-9',
      calculatedAt: new Date('2026-12-01T20:00:00.000Z'),
    });

    const result = await useCase.execute({ surveyId: 'survey-1', actorId: 'actor-1' });

    expect(result).toMatchObject({
      surveyStatus: 'CLOSED',
      isFinal: true,
      calculatedAt: '2026-12-01T20:00:00.000Z',
      totalRespondents: 2,
      minRequired: 3,
      minimumReached: false,
    });
    expect(dataReader.read).not.toHaveBeenCalled();
  });

  it('calculates live for a closed survey without stored result', async () => {
    surveyRepository.findById.mockResolvedValue(buildSurvey('CLOSED'));

    const result = await useCase.execute({ surveyId: 'survey-1', actorId: 'actor-1' });

    expect(result).toMatchObject({ surveyStatus: 'CLOSED', isFinal: false, totalRespondents: 8 });
    expect(dataReader.read).toHaveBeenCalledWith('survey-1');
  });

  it('returns a valid response when nobody answered', async () => {
    dataReader.read.mockResolvedValue(buildResultsData({ totalRespondents: 0 }));

    const result = await useCase.execute({ surveyId: 'survey-1', actorId: 'actor-1' });

    expect(result).toMatchObject({ totalRespondents: 0, minimumReached: false });
    expect(result.items[0]).toMatchObject({ hasResponses: false, answered: 0 });
  });
});
