import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { SurveyQuestion } from '../domain/entities/survey-question.js';
import type { SurveySection } from '../domain/entities/survey-section.js';
import type { Survey } from '../domain/entities/survey.js';
import { SurveyInvalidTransitionError } from '../domain/errors/survey-invalid-transition-error.js';
import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import { SurveyNotPublishableError } from '../domain/errors/survey-not-publishable-error.js';
import type { SurveyCatalogReader } from '../domain/ports/survey-catalog-reader.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyQuestionRepository } from '../domain/ports/survey-question-repository.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import type { SurveyScaleReader } from '../domain/ports/survey-scale-reader.js';
import type { SurveySectionRepository } from '../domain/ports/survey-section-repository.js';
import { PublishSurveyUseCase } from './publish-survey.js';

describe('PublishSurveyUseCase (T-035-11, CA1)', () => {
  const NOW = new Date('2026-12-01T14:00:00.000Z');

  let surveyRepository: MockProxy<SurveyRepository>;
  let sectionRepository: MockProxy<SurveySectionRepository>;
  let questionRepository: MockProxy<SurveyQuestionRepository>;
  let catalogReader: MockProxy<SurveyCatalogReader>;
  let scaleReader: MockProxy<SurveyScaleReader>;
  let permissionChecker: MockProxy<SurveyPermissionChecker>;
  let auditLogger: MockProxy<AuditLogger>;
  let unitOfWork: UnitOfWork;
  let useCase: PublishSurveyUseCase;

  let draftSurvey: Survey;
  let sections: SurveySection[];
  let questions: SurveyQuestion[];

  beforeEach(() => {
    surveyRepository = mock<SurveyRepository>();
    sectionRepository = mock<SurveySectionRepository>();
    questionRepository = mock<SurveyQuestionRepository>();
    catalogReader = mock<SurveyCatalogReader>();
    scaleReader = mock<SurveyScaleReader>();
    permissionChecker = mock<SurveyPermissionChecker>();
    auditLogger = mock<AuditLogger>();
    unitOfWork = {
      run: async <T>(work: () => Promise<T>): Promise<T> => await work(),
    };

    draftSurvey = {
      id: 'survey-1',
      sessionId: 'sess-1',
      title: 'Encuesta empleadores 2026',
      status: 'DRAFT',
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

    sections = [
      {
        id: 'sec-1',
        surveyId: 'survey-1',
        kind: 'PROCESS',
        title: 'Medición AG',
        order: 1,
        processExecutionId: 'exec-1',
        processType: 'P623',
        templateVersionId: 'tpl-1',
        catalogVersionId: 'cat-1',
        createdBy: 'user-1',
        createdAt: new Date('2026-12-01T10:00:00.000Z'),
      },
    ];

    questions = [
      {
        id: 'q-1',
        sectionId: 'sec-1',
        type: 'AG',
        educationalObjectiveId: null,
        graduateAttributeId: 'ag-1',
        text: '¿Aplica conocimientos?',
        scaleId: 'scale-1',
        required: true,
        order: 1,
        createdBy: 'user-1',
        updatedBy: null,
        createdAt: new Date('2026-12-01T10:00:00.000Z'),
        updatedAt: new Date('2026-12-01T10:00:00.000Z'),
      },
    ];

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    surveyRepository.findByIdForUpdate.mockResolvedValue(draftSurvey);
    sectionRepository.listBySurvey.mockResolvedValue(sections);
    questionRepository.listBySurvey.mockResolvedValue(questions);
    surveyRepository.transition.mockResolvedValue({
      ...draftSurvey,
      status: 'PUBLISHED',
      publishedAt: NOW,
      publishedBy: 'member-1',
      updatedBy: 'member-1',
      updatedAt: NOW,
    });
    catalogReader.findItems.mockResolvedValue([
      { id: 'ag-1', code: 'AG-C01', statement: 'Enunciado AG' },
    ]);
    scaleReader.findByIds.mockResolvedValue([
      { id: 'scale-1', code: 'EVIDENCE_4', name: 'Evidencia 4 niveles' },
    ]);
    auditLogger.log.mockResolvedValue(undefined);

    useCase = new PublishSurveyUseCase({
      surveyRepository,
      sectionRepository,
      questionRepository,
      catalogReader,
      scaleReader,
      permissionChecker,
      unitOfWork,
      auditLogger,
      clock: () => NOW,
    });
  });

  it('publishes a complete draft and audits the state change', async () => {
    const result = await useCase.execute({
      surveyId: 'survey-1',
      actorId: 'member-1',
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'member-1',
      permission: 'encuesta.publicar',
      scope: 'GLOBAL',
    });
    expect(surveyRepository.transition).toHaveBeenCalledWith({
      id: 'survey-1',
      from: 'DRAFT',
      to: 'PUBLISHED',
      actorId: 'member-1',
      at: NOW,
    });
    expect(auditLogger.log).toHaveBeenCalledWith({
      actor: 'member-1',
      action: 'STATE_CHANGE',
      entity: 'Survey',
      entityId: 'survey-1',
      before: { status: 'DRAFT' },
      after: { status: 'PUBLISHED' },
    });
    expect(result.status).toBe('PUBLISHED');
    expect(result.publishedAt).toBe(NOW.toISOString());
    expect(result.closedAt).toBeNull();
    expect(result.closeReason).toBeNull();
  });

  it('rejects when permission is denied without touching the repository', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(useCase.execute({ surveyId: 'survey-1', actorId: 'guest-1' })).rejects.toThrow(
      ForbiddenError,
    );

    expect(surveyRepository.findByIdForUpdate).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('throws SurveyNotFoundError when the survey does not exist', async () => {
    surveyRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(useCase.execute({ surveyId: 'missing', actorId: 'member-1' })).rejects.toThrow(
      SurveyNotFoundError,
    );
  });

  it('rejects publishing a survey that is not in DRAFT', async () => {
    surveyRepository.findByIdForUpdate.mockResolvedValue({
      ...draftSurvey,
      status: 'PUBLISHED',
    });

    await expect(useCase.execute({ surveyId: 'survey-1', actorId: 'member-1' })).rejects.toThrow(
      SurveyInvalidTransitionError,
    );

    expect(surveyRepository.transition).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('rejects publishing when a closed question has no scale', async () => {
    questionRepository.listBySurvey.mockResolvedValue([
      {
        ...questions[0]!,
        scaleId: null,
      },
    ]);

    await expect(useCase.execute({ surveyId: 'survey-1', actorId: 'member-1' })).rejects.toThrow(
      SurveyNotPublishableError,
    );

    expect(surveyRepository.transition).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('rejects the second concurrent publish with a typed conflict', async () => {
    surveyRepository.transition.mockResolvedValue(null);

    await expect(useCase.execute({ surveyId: 'survey-1', actorId: 'member-1' })).rejects.toThrow(
      SurveyInvalidTransitionError,
    );

    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('validates the DTO before returning it', async () => {
    surveyRepository.transition.mockResolvedValue({
      ...draftSurvey,
      status: 'INVALID_STATUS' as never,
    });

    await expect(useCase.execute({ surveyId: 'survey-1', actorId: 'member-1' })).rejects.toThrow();
  });
});
