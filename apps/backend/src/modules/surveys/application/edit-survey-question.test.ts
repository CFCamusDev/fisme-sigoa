import { SURVEY_QUESTION_TEXT_MAX_LENGTH } from '@sigoa/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { SurveyQuestion } from '../domain/entities/survey-question.js';
import type { Survey } from '../domain/entities/survey.js';
import { InvalidSurveyDataError } from '../domain/errors/invalid-survey-data-error.js';
import { SurveyNotEditableError } from '../domain/errors/survey-not-editable-error.js';
import { SurveyQuestionNotFoundError } from '../domain/errors/survey-question-not-found-error.js';
import { SurveyScaleNotFoundError } from '../domain/errors/survey-scale-not-found-error.js';
import type { SurveyCatalogReader } from '../domain/ports/survey-catalog-reader.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyQuestionRepository } from '../domain/ports/survey-question-repository.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import type { SurveyScaleReader } from '../domain/ports/survey-scale-reader.js';
import type { SurveySectionRepository } from '../domain/ports/survey-section-repository.js';
import { EditSurveyQuestionUseCase } from './edit-survey-question.js';

describe('EditSurveyQuestionUseCase (T-034-26, CA2)', () => {
  const NOW = new Date('2026-12-01T11:00:00.000Z');

  let surveyRepository: MockProxy<SurveyRepository>;
  let sectionRepository: MockProxy<SurveySectionRepository>;
  let questionRepository: MockProxy<SurveyQuestionRepository>;
  let catalogReader: MockProxy<SurveyCatalogReader>;
  let scaleReader: MockProxy<SurveyScaleReader>;
  let permissionChecker: MockProxy<SurveyPermissionChecker>;
  let auditLogger: MockProxy<AuditLogger>;
  let unitOfWork: UnitOfWork;
  let useCase: EditSurveyQuestionUseCase;

  let currentQuestion: SurveyQuestion;
  let currentSurvey: Survey;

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

    currentSurvey = {
      id: 'survey-1',
      sessionId: 'sess-1',
      title: 'Encuesta 2026',
      status: 'DRAFT',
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
    };

    currentQuestion = {
      id: 'q-ag-1',
      sectionId: 'sec-1',
      type: 'AG',
      educationalObjectiveId: null,
      graduateAttributeId: 'ag-1',
      text: 'Enunciado oficial del atributo',
      scaleId: 'scale-1',
      required: true,
      order: 1,
      createdBy: 'user-1',
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
    };

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    questionRepository.findById.mockImplementation(async (id) =>
      id === currentQuestion.id ? currentQuestion : null,
    );
    sectionRepository.findById.mockResolvedValue({
      id: 'sec-1',
      surveyId: 'survey-1',
      kind: 'PROCESS',
      title: 'Medición AG',
      order: 2,
      processExecutionId: 'exec-1',
      processType: 'P623',
      templateVersionId: 'tpl-1',
      catalogVersionId: 'cat-1',
      createdBy: 'user-1',
      createdAt: NOW,
    });
    surveyRepository.findByIdForUpdate.mockImplementation(async () => currentSurvey);
    scaleReader.findByIds.mockImplementation(async (ids) =>
      ids
        .filter((id) => id === 'scale-1' || id === 'scale-2')
        .map((id) => ({
          id,
          code: id === 'scale-1' ? 'EVIDENCE_4' : 'LIKERT_5',
          name: id === 'scale-1' ? 'Evidencia 4' : 'Likert 5',
        })),
    );
    catalogReader.findItems.mockResolvedValue([
      {
        id: 'ag-1',
        code: 'AG-C01',
        statement: 'Enunciado oficial del atributo',
      },
    ]);
    questionRepository.update.mockImplementation(async (_id, changes, actorId, now) => ({
      ...currentQuestion,
      ...(changes.text !== undefined ? { text: changes.text } : {}),
      ...(changes.scaleId !== undefined ? { scaleId: changes.scaleId } : {}),
      ...(changes.required !== undefined ? { required: changes.required } : {}),
      updatedBy: actorId,
      updatedAt: now,
    }));
    auditLogger.log.mockResolvedValue(undefined);

    useCase = new EditSurveyQuestionUseCase({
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

  it('denies a user without the permission', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(
      useCase.execute({ questionId: 'q-ag-1', text: 'Nuevo', actorId: 'user-1' }),
    ).rejects.toThrow(ForbiddenError);

    expect(questionRepository.update).not.toHaveBeenCalled();
  });

  it('changes the text and keeps the official statement', async () => {
    const result = await useCase.execute({
      questionId: 'q-ag-1',
      text: 'Texto reformulado para empleadores',
      actorId: 'user-2',
    });

    expect(result.text).toBe('Texto reformulado para empleadores');
    expect(result.officialStatement).toBe('Enunciado oficial del atributo');
    expect(result.catalogItemCode).toBe('AG-C01');
  });

  it('changes and clears the scale of a closed question', async () => {
    const changed = await useCase.execute({
      questionId: 'q-ag-1',
      scaleId: 'scale-2',
      actorId: 'user-2',
    });
    expect(changed.scaleId).toBe('scale-2');
    expect(changed.scaleName).toBe('Likert 5');

    const cleared = await useCase.execute({
      questionId: 'q-ag-1',
      scaleId: null,
      actorId: 'user-2',
    });
    expect(cleared.scaleId).toBeNull();
    expect(cleared.scaleName).toBeNull();
  });

  it('rejects a scale on an open question', async () => {
    currentQuestion = {
      ...currentQuestion,
      id: 'q-open',
      type: 'OPEN',
      graduateAttributeId: null,
      scaleId: null,
      required: false,
    };

    await expect(
      useCase.execute({
        questionId: 'q-open',
        scaleId: 'scale-1',
        actorId: 'user-1',
      }),
    ).rejects.toThrow(InvalidSurveyDataError);
  });

  it('rejects a scale that does not exist', async () => {
    await expect(
      useCase.execute({
        questionId: 'q-ag-1',
        scaleId: 'scale-inexistente',
        actorId: 'user-1',
      }),
    ).rejects.toThrow(SurveyScaleNotFoundError);
  });

  it('rejects making the DNI or the declaration optional', async () => {
    currentQuestion = {
      ...currentQuestion,
      id: 'q-dni',
      type: 'RESPONDENT_DNI',
      graduateAttributeId: null,
      scaleId: null,
    };
    await expect(
      useCase.execute({ questionId: 'q-dni', required: false, actorId: 'user-1' }),
    ).rejects.toThrow(InvalidSurveyDataError);

    currentQuestion = {
      ...currentQuestion,
      id: 'q-decl',
      type: 'DECLARATION',
    };
    await expect(
      useCase.execute({ questionId: 'q-decl', required: false, actorId: 'user-1' }),
    ).rejects.toThrow(InvalidSurveyDataError);
  });

  it('rejects an empty text and a text longer than 2000 characters', async () => {
    await expect(
      useCase.execute({ questionId: 'q-ag-1', text: '   ', actorId: 'user-1' }),
    ).rejects.toThrow(InvalidSurveyDataError);

    await expect(
      useCase.execute({
        questionId: 'q-ag-1',
        text: 'a'.repeat(SURVEY_QUESTION_TEXT_MAX_LENGTH + 1),
        actorId: 'user-1',
      }),
    ).rejects.toThrow(InvalidSurveyDataError);
  });

  it('rejects the change when the survey is not a draft', async () => {
    currentSurvey = { ...currentSurvey, status: 'PUBLISHED' };

    await expect(
      useCase.execute({
        questionId: 'q-ag-1',
        text: 'Cambio no permitido',
        actorId: 'user-1',
      }),
    ).rejects.toThrow(SurveyNotEditableError);
  });

  it('locks the survey before reading the status', async () => {
    const order: string[] = [];
    surveyRepository.findByIdForUpdate.mockImplementation(async () => {
      order.push('lock');
      return { ...currentSurvey, status: 'PUBLISHED' };
    });
    const findSpy = vi.spyOn(questionRepository, 'findById').mockImplementation(async () => {
      order.push('readQuestion');
      return currentQuestion;
    });

    await expect(
      useCase.execute({
        questionId: 'q-ag-1',
        text: 'Nuevo texto',
        actorId: 'user-1',
      }),
    ).rejects.toThrow(SurveyNotEditableError);

    expect(order).toEqual(['readQuestion', 'lock', 'readQuestion']);
    expect(findSpy).toHaveBeenCalledTimes(2);
    expect(questionRepository.update).not.toHaveBeenCalled();
  });

  it('does not write or audit when nothing changes', async () => {
    const result = await useCase.execute({
      questionId: 'q-ag-1',
      text: 'Enunciado oficial del atributo',
      scaleId: 'scale-1',
      required: true,
      actorId: 'user-1',
    });

    expect(result.text).toBe('Enunciado oficial del atributo');
    expect(questionRepository.update).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('audits the change with the previous and the new values', async () => {
    await useCase.execute({
      questionId: 'q-ag-1',
      text: 'Texto actualizado',
      scaleId: 'scale-2',
      actorId: 'user-2',
    });

    expect(auditLogger.log).toHaveBeenCalledWith({
      actor: 'user-2',
      action: 'UPDATE',
      entity: 'SurveyQuestion',
      entityId: 'q-ag-1',
      before: {
        text: 'Enunciado oficial del atributo',
        scaleId: 'scale-1',
        required: true,
      },
      after: {
        text: 'Texto actualizado',
        scaleId: 'scale-2',
        required: true,
      },
    });
  });

  it('fails with 404 when the question does not exist', async () => {
    await expect(
      useCase.execute({
        questionId: 'q-inexistente',
        text: 'Nuevo texto',
        actorId: 'user-1',
      }),
    ).rejects.toThrow(SurveyQuestionNotFoundError);
  });
});
