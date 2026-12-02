import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { DuplicateSurveyTitleError } from '../domain/errors/duplicate-survey-title-error.js';
import { InvalidSurveyDataError } from '../domain/errors/invalid-survey-data-error.js';
import { SurveyExecutionNotInSessionError } from '../domain/errors/survey-execution-not-in-session-error.js';
import { SurveyExecutionNotOpenError } from '../domain/errors/survey-execution-not-open-error.js';
import { SurveyLimitReachedError } from '../domain/errors/survey-limit-reached-error.js';
import { SurveySessionNotFoundError } from '../domain/errors/survey-session-not-found-error.js';
import { SurveyTemplateNotPublishedError } from '../domain/errors/survey-template-not-published-error.js';
import type { SurveyCatalogReader } from '../domain/ports/survey-catalog-reader.js';
import type { SurveyMinParticipationProvider } from '../domain/ports/survey-min-participation-provider.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyProcessExecutionReader } from '../domain/ports/survey-process-execution-reader.js';
import type { SurveyQuestionRepository } from '../domain/ports/survey-question-repository.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import type { SurveyScaleReader } from '../domain/ports/survey-scale-reader.js';
import type { SurveySectionRepository } from '../domain/ports/survey-section-repository.js';
import type { SurveySessionReader } from '../domain/ports/survey-session-reader.js';
import type { SurveyTemplateReader } from '../domain/ports/survey-template-reader.js';
import {
  CreateSurveyFromTemplateUseCase,
  SURVEY_MAX_PER_SESSION,
} from './create-survey-from-template.js';

describe('CreateSurveyFromTemplateUseCase (T-034-25)', () => {
  const NOW = new Date('2026-12-01T10:00:00.000Z');

  let surveyRepository: MockProxy<SurveyRepository>;
  let sectionRepository: MockProxy<SurveySectionRepository>;
  let questionRepository: MockProxy<SurveyQuestionRepository>;
  let sessionReader: MockProxy<SurveySessionReader>;
  let executionReader: MockProxy<SurveyProcessExecutionReader>;
  let catalogReader: MockProxy<SurveyCatalogReader>;
  let templateReader: MockProxy<SurveyTemplateReader>;
  let scaleReader: MockProxy<SurveyScaleReader>;
  let minParticipationProvider: MockProxy<SurveyMinParticipationProvider>;
  let permissionChecker: MockProxy<SurveyPermissionChecker>;
  let unitOfWork: UnitOfWork;
  let auditLogger: MockProxy<AuditLogger>;
  let useCase: CreateSurveyFromTemplateUseCase;

  beforeEach(() => {
    surveyRepository = mock<SurveyRepository>();
    sectionRepository = mock<SurveySectionRepository>();
    questionRepository = mock<SurveyQuestionRepository>();
    sessionReader = mock<SurveySessionReader>();
    executionReader = mock<SurveyProcessExecutionReader>();
    catalogReader = mock<SurveyCatalogReader>();
    templateReader = mock<SurveyTemplateReader>();
    scaleReader = mock<SurveyScaleReader>();
    minParticipationProvider = mock<SurveyMinParticipationProvider>();
    permissionChecker = mock<SurveyPermissionChecker>();
    auditLogger = mock<AuditLogger>();
    unitOfWork = {
      run: async <T>(work: () => Promise<T>): Promise<T> => await work(),
    };

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    sessionReader.findById.mockResolvedValue({
      id: 'sess-1',
      sessionDate: '2026-11-20',
      executionIds: ['exec-oe', 'exec-ag'],
    });
    executionReader.findByIds.mockResolvedValue([
      {
        id: 'exec-oe',
        name: 'Revisión OE 2026',
        type: 'P613',
        status: 'IN_PROGRESS',
        catalogVersionId: 'cat-1',
      },
      {
        id: 'exec-ag',
        name: 'Medición AG 2026',
        type: 'P623',
        status: 'PLANNED',
        catalogVersionId: 'cat-1',
      },
    ]);
    surveyRepository.listBySession.mockResolvedValue([]);
    templateReader.findPublishedVersions.mockResolvedValue([
      { code: 'ENC-A5', versionId: 'tpl-ver-a5' },
      { code: 'ENC-A10', versionId: 'tpl-ver-a10' },
    ]);
    scaleReader.findByCodes.mockResolvedValue([
      { id: 'scale-num', code: 'NUMERIC_1_5', name: 'Numérica 1-5' },
      { id: 'scale-ev', code: 'EVIDENCE_4', name: 'Evidencia 4 niveles' },
    ]);
    catalogReader.listObjectives.mockResolvedValue([
      { id: 'oe-1', code: 'OEP1', statement: 'Enunciado OE 1' },
    ]);
    catalogReader.listAttributes.mockResolvedValue([
      { id: 'ag-1', code: 'AG-C01', statement: 'Enunciado AG 1' },
    ]);
    minParticipationProvider.resolveAt.mockResolvedValue(3);
    surveyRepository.create.mockImplementation(async (input) => ({
      id: 'survey-1',
      sessionId: input.sessionId,
      title: input.title,
      status: 'DRAFT',
      minParticipation: input.minParticipation,
      publishedAt: null,
      publishedBy: null,
      closedAt: null,
      closedBy: null,
      closeReason: null,
      createdBy: input.createdBy,
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
    }));
    sectionRepository.createMany.mockImplementation(async (inputs) =>
      inputs.map((input, index) => ({
        id: `sec-${index + 1}`,
        surveyId: input.surveyId,
        kind: input.kind,
        title: input.title,
        order: input.order,
        processExecutionId: input.processExecutionId ?? null,
        processType: input.processType ?? null,
        templateVersionId: input.templateVersionId ?? null,
        catalogVersionId: input.catalogVersionId ?? null,
        createdBy: input.createdBy,
        createdAt: NOW,
      })),
    );
    questionRepository.createMany.mockImplementation(async (inputs) =>
      inputs.map((input, index) => ({
        id: `q-${index + 1}`,
        sectionId: input.sectionId,
        type: input.type,
        educationalObjectiveId: input.educationalObjectiveId ?? null,
        graduateAttributeId: input.graduateAttributeId ?? null,
        text: input.text,
        scaleId: input.scaleId ?? null,
        required: input.required ?? true,
        order: input.order,
        createdBy: input.createdBy,
        updatedBy: null,
        createdAt: NOW,
        updatedAt: NOW,
      })),
    );
    auditLogger.log.mockResolvedValue(undefined);

    useCase = new CreateSurveyFromTemplateUseCase({
      surveyRepository,
      sectionRepository,
      questionRepository,
      sessionReader,
      executionReader,
      catalogReader,
      templateReader,
      scaleReader,
      minParticipationProvider,
      permissionChecker,
      unitOfWork,
      auditLogger,
      clock: () => NOW,
    });
  });

  it('denies a user without the encuesta.editar permission and persists nothing', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(
      useCase.execute({ sessionId: 'sess-1', title: 'Encuesta', actorId: 'user-1' }),
    ).rejects.toThrow(ForbiddenError);

    expect(surveyRepository.create).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('creates the survey with a section per process and the standard questions and audits it', async () => {
    const result = await useCase.execute({
      sessionId: 'sess-1',
      title: '  Encuesta anual 2026  ',
      actorId: 'user-1',
    });

    expect(result.title).toBe('Encuesta anual 2026');
    expect(result.sections.map((section) => section.kind)).toEqual([
      'RESPONDENT',
      'PROCESS',
      'PROCESS',
      'OPEN',
    ]);
    expect(result.sections[0]?.questions).toHaveLength(4);
    expect(result.sections[1]?.questions[0]?.catalogItemCode).toBe('OEP1');
    expect(result.sections[2]?.questions[0]?.catalogItemCode).toBe('AG-C01');
    expect(result.sections[3]?.questions).toHaveLength(3);
    expect(auditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        actor: 'user-1',
        action: 'CREATE',
        entity: 'Survey',
        entityId: 'survey-1',
      }),
    );
  });

  it('uses all the session executions that have a survey by default', async () => {
    sessionReader.findById.mockResolvedValue({
      id: 'sess-1',
      sessionDate: '2026-11-20',
      executionIds: ['exec-direct', 'exec-ag'],
    });
    executionReader.findByIds.mockResolvedValue([
      {
        id: 'exec-direct',
        name: 'Medición directa',
        type: 'P622',
        status: 'IN_PROGRESS',
        catalogVersionId: 'cat-1',
      },
      {
        id: 'exec-ag',
        name: 'Medición AG',
        type: 'P623',
        status: 'IN_PROGRESS',
        catalogVersionId: 'cat-1',
      },
    ]);

    const result = await useCase.execute({
      sessionId: 'sess-1',
      title: 'Encuesta mixta',
      actorId: 'user-1',
    });

    const processSections = result.sections.filter((section) => section.kind === 'PROCESS');
    expect(processSections).toHaveLength(1);
    expect(processSections[0]?.processExecutionId).toBe('exec-ag');
  });

  it('uses only the requested executions', async () => {
    const result = await useCase.execute({
      sessionId: 'sess-1',
      title: 'Solo revisión',
      executionIds: ['exec-oe'],
      actorId: 'user-1',
    });

    expect(executionReader.findByIds).toHaveBeenCalledWith(['exec-oe']);
    const processSections = result.sections.filter((section) => section.kind === 'PROCESS');
    expect(processSections).toHaveLength(1);
    expect(processSections[0]?.processExecutionId).toBe('exec-oe');
  });

  it('rejects an execution that is not linked to the session', async () => {
    await expect(
      useCase.execute({
        sessionId: 'sess-1',
        title: 'Encuesta inválida',
        executionIds: ['exec-ajena'],
        actorId: 'user-1',
      }),
    ).rejects.toThrow(SurveyExecutionNotInSessionError);
  });

  it('rejects an execution that is not open', async () => {
    executionReader.findByIds.mockResolvedValue([
      {
        id: 'exec-oe',
        name: 'Revisión cerrada',
        type: 'P613',
        status: 'CLOSED',
        catalogVersionId: 'cat-1',
      },
    ]);

    await expect(
      useCase.execute({
        sessionId: 'sess-1',
        title: 'Encuesta cerrada',
        executionIds: ['exec-oe'],
        actorId: 'user-1',
      }),
    ).rejects.toThrow(SurveyExecutionNotOpenError);
  });

  it('rejects direct measurement when requested explicitly', async () => {
    sessionReader.findById.mockResolvedValue({
      id: 'sess-1',
      sessionDate: '2026-11-20',
      executionIds: ['exec-direct'],
    });
    executionReader.findByIds.mockResolvedValue([
      {
        id: 'exec-direct',
        name: 'Medición directa',
        type: 'P622',
        status: 'IN_PROGRESS',
        catalogVersionId: 'cat-1',
      },
    ]);

    await expect(
      useCase.execute({
        sessionId: 'sess-1',
        title: 'Encuesta directa',
        executionIds: ['exec-direct'],
        actorId: 'user-1',
      }),
    ).rejects.toThrow(InvalidSurveyDataError);
  });

  it('fails when the annex template is not published', async () => {
    templateReader.findPublishedVersions.mockResolvedValue([
      { code: 'ENC-A5', versionId: 'tpl-ver-a5' },
    ]);

    await expect(
      useCase.execute({
        sessionId: 'sess-1',
        title: 'Sin plantilla',
        actorId: 'user-1',
      }),
    ).rejects.toThrow(SurveyTemplateNotPublishedError);
  });

  it('stores the minimum participation in force at the session date', async () => {
    minParticipationProvider.resolveAt.mockResolvedValue(5);

    const result = await useCase.execute({
      sessionId: 'sess-1',
      title: 'Encuesta parámetro',
      actorId: 'user-1',
    });

    expect(minParticipationProvider.resolveAt).toHaveBeenCalledWith('2026-11-20');
    expect(result.minParticipation).toBe(5);
  });

  it('fails with 404 when the session does not exist', async () => {
    sessionReader.findById.mockResolvedValue(null);

    await expect(
      useCase.execute({
        sessionId: 'sess-inexistente',
        title: 'Encuesta',
        actorId: 'user-1',
      }),
    ).rejects.toThrow(SurveySessionNotFoundError);
  });

  it('rejects the twenty-first survey of a session', async () => {
    surveyRepository.listBySession.mockResolvedValue(
      Array.from({ length: SURVEY_MAX_PER_SESSION }, (_, index) => ({
        id: `survey-${index + 1}`,
        sessionId: 'sess-1',
        title: `Encuesta ${index + 1}`,
        status: 'DRAFT' as const,
        minParticipation: 3,
        publishedAt: null,
        publishedBy: null,
        closedAt: null,
        closedBy: null,
        closeReason: null,
        createdBy: 'user-1',
        updatedBy: null,
        createdAt: NOW,
        updatedAt: NOW,
      })),
    );

    await expect(
      useCase.execute({
        sessionId: 'sess-1',
        title: 'Encuesta 21',
        actorId: 'user-1',
      }),
    ).rejects.toThrow(SurveyLimitReachedError);
  });

  it('propagates the duplicate title error without auditing', async () => {
    surveyRepository.create.mockRejectedValue(new DuplicateSurveyTitleError());

    await expect(
      useCase.execute({
        sessionId: 'sess-1',
        title: 'Título duplicado',
        actorId: 'user-1',
      }),
    ).rejects.toThrow(DuplicateSurveyTitleError);

    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('validates the response before returning it', async () => {
    surveyRepository.create.mockImplementation(async (input) => ({
      id: 'survey-bad',
      sessionId: input.sessionId,
      title: input.title,
      status: 'INVALID_STATUS' as never,
      minParticipation: input.minParticipation,
      publishedAt: null,
      publishedBy: null,
      closedAt: null,
      closedBy: null,
      closeReason: null,
      createdBy: input.createdBy,
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
    }));

    await expect(
      useCase.execute({
        sessionId: 'sess-1',
        title: 'Encuesta inválida',
        actorId: 'user-1',
      }),
    ).rejects.toThrow();
  });
});
