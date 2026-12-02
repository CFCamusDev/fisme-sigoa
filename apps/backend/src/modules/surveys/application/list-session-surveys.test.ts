import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { Survey } from '../domain/entities/survey.js';
import type { SurveyCatalogReader } from '../domain/ports/survey-catalog-reader.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyQuestionRepository } from '../domain/ports/survey-question-repository.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import type { SurveyScaleReader } from '../domain/ports/survey-scale-reader.js';
import type { SurveySectionRepository } from '../domain/ports/survey-section-repository.js';
import type { SurveySessionLinkRepository } from '../domain/ports/survey-session-link-repository.js';
import type { SurveySessionReader } from '../domain/ports/survey-session-reader.js';
import { ListSessionSurveysUseCase } from './list-session-surveys.js';

function buildSurvey(id: string, status: Survey['status']): Survey {
  return {
    id,
    sessionId: 'sess-1',
    title: `Encuesta ${id}`,
    status,
    minParticipation: 3,
    publishedAt: null,
    publishedBy: null,
    closedAt: null,
    closedBy: null,
    closeReason: null,
    createdBy: 'user-1',
    updatedBy: null,
    createdAt: new Date('2026-12-01T10:00:00.000Z'),
    updatedAt: new Date('2026-12-01T10:00:00.000Z'),
  };
}

describe('ListSessionSurveysUseCase session link flag (HU-037)', () => {
  let surveyRepository: MockProxy<SurveyRepository>;
  let sessionLinkRepository: MockProxy<SurveySessionLinkRepository>;
  let useCase: ListSessionSurveysUseCase;

  beforeEach(() => {
    surveyRepository = mock<SurveyRepository>();
    sessionLinkRepository = mock<SurveySessionLinkRepository>();
    const sectionRepository = mock<SurveySectionRepository>();
    const questionRepository = mock<SurveyQuestionRepository>();
    const sessionReader = mock<SurveySessionReader>();
    sectionRepository.listBySurvey.mockResolvedValue([]);
    questionRepository.listBySurvey.mockResolvedValue([]);
    sessionReader.findById.mockResolvedValue({ id: 'sess-1' } as never);
    useCase = new ListSessionSurveysUseCase({
      surveyRepository,
      sectionRepository,
      questionRepository,
      sessionReader,
      sessionLinkRepository,
      catalogReader: mock<SurveyCatalogReader>(),
      scaleReader: mock<SurveyScaleReader>(),
      permissionChecker: mock<SurveyPermissionChecker>(),
    });
  });

  it('flags only published surveys that have an active link', async () => {
    surveyRepository.listBySession.mockResolvedValue([
      buildSurvey('s-active', 'PUBLISHED'),
      buildSurvey('s-none', 'PUBLISHED'),
      buildSurvey('s-closed', 'CLOSED'),
    ]);
    sessionLinkRepository.listActiveSurveyIds.mockResolvedValue(['s-active', 's-closed']);

    const result = await useCase.execute({ sessionId: 'sess-1', actorId: 'user-1' });

    expect(result.items.map((item) => [item.id, item.sessionLinkActive])).toEqual([
      ['s-active', true],
      ['s-none', false],
      ['s-closed', false],
    ]);
  });
});
