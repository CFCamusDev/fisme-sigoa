import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { Survey } from '../domain/entities/survey.js';
import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import type { SurveyParticipationSummaryReader } from '../domain/ports/survey-participation-summary-reader.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import { GetSurveyParticipationUseCase } from './get-survey-participation.js';

describe('GetSurveyParticipationUseCase (HU-039, T-039-07, CA1)', () => {
  const NOW = new Date('2026-12-02T15:00:00.000Z');

  let surveyRepository: MockProxy<SurveyRepository>;
  let summaryReader: MockProxy<SurveyParticipationSummaryReader>;
  let permissionChecker: MockProxy<SurveyPermissionChecker>;
  let useCase: GetSurveyParticipationUseCase;
  let survey: Survey;

  beforeEach(() => {
    surveyRepository = mock<SurveyRepository>();
    summaryReader = mock<SurveyParticipationSummaryReader>();
    permissionChecker = mock<SurveyPermissionChecker>();
    survey = {
      id: 'survey-1',
      sessionId: 'sess-1',
      title: 'Encuesta empleadores 2026',
      status: 'PUBLISHED',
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
    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    surveyRepository.findById.mockResolvedValue(survey);
    summaryReader.getCounts.mockResolvedValue({ invited: 10, answered: 2, pending: 7, expired: 1 });
    useCase = new GetSurveyParticipationUseCase({
      surveyRepository,
      summaryReader,
      permissionChecker,
      clock: () => NOW,
    });
  });

  it('returns invited, answered, pending and minimum required', async () => {
    const result = await useCase.execute({ surveyId: 'survey-1', actorId: 'actor-1' });

    expect(result).toEqual({
      surveyId: 'survey-1',
      surveyStatus: 'PUBLISHED',
      invited: 10,
      answered: 2,
      pending: 7,
      expired: 1,
      minRequired: 3,
      remainingToMinimum: 1,
      minimumReached: false,
      generatedAt: NOW.toISOString(),
    });
    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'encuesta.ver',
      scope: 'GLOBAL',
    });
    expect(summaryReader.getCounts).toHaveBeenCalledWith('survey-1', NOW);
  });

  it('reports the minimum as reached when answers meet the snapshot', async () => {
    summaryReader.getCounts.mockResolvedValue({ invited: 4, answered: 3, pending: 1, expired: 0 });

    const result = await useCase.execute({ surveyId: 'survey-1', actorId: 'actor-1' });

    expect(result.minimumReached).toBe(true);
    expect(result.remainingToMinimum).toBe(0);
  });

  it('returns the status of a closed survey and zeros without invitations', async () => {
    surveyRepository.findById.mockResolvedValue({ ...survey, status: 'CLOSED' });
    summaryReader.getCounts.mockResolvedValue({ invited: 0, answered: 0, pending: 0, expired: 0 });

    const result = await useCase.execute({ surveyId: 'survey-1', actorId: 'actor-1' });

    expect(result.surveyStatus).toBe('CLOSED');
    expect(result.remainingToMinimum).toBe(3);
  });

  it('denies access without permission and reads nothing', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(useCase.execute({ surveyId: 'survey-1', actorId: 'actor-1' })).rejects.toThrow(
      ForbiddenError,
    );
    expect(surveyRepository.findById).not.toHaveBeenCalled();
    expect(summaryReader.getCounts).not.toHaveBeenCalled();
  });

  it('throws not found for an unknown survey without counting', async () => {
    surveyRepository.findById.mockResolvedValue(null);

    await expect(useCase.execute({ surveyId: 'missing', actorId: 'actor-1' })).rejects.toThrow(
      SurveyNotFoundError,
    );
    expect(summaryReader.getCounts).not.toHaveBeenCalled();
  });
});
