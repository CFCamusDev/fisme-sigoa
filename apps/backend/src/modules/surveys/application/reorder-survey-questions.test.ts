import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { SurveyQuestion } from '../domain/entities/survey-question.js';
import type { SurveySection } from '../domain/entities/survey-section.js';
import type { Survey } from '../domain/entities/survey.js';
import { InvalidSurveyOrderError } from '../domain/errors/invalid-survey-order-error.js';
import { SurveyNotEditableError } from '../domain/errors/survey-not-editable-error.js';
import type { SurveyCatalogReader } from '../domain/ports/survey-catalog-reader.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyQuestionRepository } from '../domain/ports/survey-question-repository.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import type { SurveyScaleReader } from '../domain/ports/survey-scale-reader.js';
import type { SurveySectionRepository } from '../domain/ports/survey-section-repository.js';
import { ReorderSurveyQuestionsUseCase } from './reorder-survey-questions.js';

describe('ReorderSurveyQuestionsUseCase (T-034-27)', () => {
  const NOW = new Date('2026-12-01T12:00:00.000Z');

  let surveyRepository: MockProxy<SurveyRepository>;
  let sectionRepository: MockProxy<SurveySectionRepository>;
  let questionRepository: MockProxy<SurveyQuestionRepository>;
  let catalogReader: MockProxy<SurveyCatalogReader>;
  let scaleReader: MockProxy<SurveyScaleReader>;
  let permissionChecker: MockProxy<SurveyPermissionChecker>;
  let auditLogger: MockProxy<AuditLogger>;
  let unitOfWork: UnitOfWork;
  let useCase: ReorderSurveyQuestionsUseCase;

  let currentSurvey: Survey;
  let currentSections: SurveySection[];
  let currentQuestions: SurveyQuestion[];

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

    currentSections = [
      {
        id: 'sec-resp',
        surveyId: 'survey-1',
        kind: 'RESPONDENT',
        title: 'Datos del encuestado',
        order: 1,
        processExecutionId: null,
        processType: null,
        templateVersionId: null,
        catalogVersionId: null,
        createdBy: 'user-1',
        createdAt: NOW,
      },
      {
        id: 'sec-proc-1',
        surveyId: 'survey-1',
        kind: 'PROCESS',
        title: 'Revisión OE',
        order: 2,
        processExecutionId: 'exec-1',
        processType: 'P613',
        templateVersionId: 'tpl-1',
        catalogVersionId: 'cat-1',
        createdBy: 'user-1',
        createdAt: NOW,
      },
      {
        id: 'sec-proc-2',
        surveyId: 'survey-1',
        kind: 'PROCESS',
        title: 'Medición AG',
        order: 3,
        processExecutionId: 'exec-2',
        processType: 'P623',
        templateVersionId: 'tpl-2',
        catalogVersionId: 'cat-1',
        createdBy: 'user-1',
        createdAt: NOW,
      },
      {
        id: 'sec-open',
        surveyId: 'survey-1',
        kind: 'OPEN',
        title: 'Abiertas',
        order: 4,
        processExecutionId: null,
        processType: null,
        templateVersionId: null,
        catalogVersionId: null,
        createdBy: 'user-1',
        createdAt: NOW,
      },
    ];

    currentQuestions = [
      {
        id: 'q-r1',
        sectionId: 'sec-resp',
        type: 'RESPONDENT_NAME',
        educationalObjectiveId: null,
        graduateAttributeId: null,
        text: 'Nombres',
        scaleId: null,
        required: true,
        order: 1,
        createdBy: 'user-1',
        updatedBy: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'q-p1',
        sectionId: 'sec-proc-1',
        type: 'OE',
        educationalObjectiveId: 'oe-1',
        graduateAttributeId: null,
        text: 'OEP1',
        scaleId: 'scale-1',
        required: true,
        order: 1,
        createdBy: 'user-1',
        updatedBy: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'q-p2',
        sectionId: 'sec-proc-1',
        type: 'OE',
        educationalObjectiveId: 'oe-2',
        graduateAttributeId: null,
        text: 'OEP2',
        scaleId: 'scale-1',
        required: true,
        order: 2,
        createdBy: 'user-1',
        updatedBy: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'q-p3',
        sectionId: 'sec-proc-2',
        type: 'AG',
        educationalObjectiveId: null,
        graduateAttributeId: 'ag-1',
        text: 'AG-C01',
        scaleId: 'scale-2',
        required: true,
        order: 1,
        createdBy: 'user-1',
        updatedBy: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'q-o1',
        sectionId: 'sec-open',
        type: 'OPEN',
        educationalObjectiveId: null,
        graduateAttributeId: null,
        text: 'Abierta 1',
        scaleId: null,
        required: false,
        order: 1,
        createdBy: 'user-1',
        updatedBy: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    surveyRepository.findByIdForUpdate.mockImplementation(async () => currentSurvey);
    sectionRepository.listBySurvey.mockImplementation(async () => currentSections);
    questionRepository.listBySurvey.mockImplementation(async () => currentQuestions);
    sectionRepository.applyOrder.mockImplementation(async (_surveyId, changes) => {
      const orderById = new Map(changes.map((c) => [c.id, c.order]));
      currentSections = currentSections
        .map((s) => ({ ...s, order: orderById.get(s.id) ?? s.order }))
        .sort((a, b) => a.order - b.order);
    });
    questionRepository.applyOrder.mockImplementation(async (changes) => {
      const orderById = new Map(changes.map((c) => [c.id, c.order]));
      currentQuestions = currentQuestions.map((q) => ({
        ...q,
        order: orderById.get(q.id) ?? q.order,
      }));
    });
    catalogReader.findItems.mockResolvedValue([
      { id: 'oe-1', code: 'OEP1', statement: 'OEP1' },
      { id: 'oe-2', code: 'OEP2', statement: 'OEP2' },
      { id: 'ag-1', code: 'AG-C01', statement: 'AG-C01' },
    ]);
    scaleReader.findByIds.mockResolvedValue([
      { id: 'scale-1', code: 'NUMERIC_1_5', name: 'Numérica' },
      { id: 'scale-2', code: 'EVIDENCE_4', name: 'Evidencia' },
    ]);
    auditLogger.log.mockResolvedValue(undefined);

    useCase = new ReorderSurveyQuestionsUseCase({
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
      useCase.execute({
        surveyId: 'survey-1',
        sections: [],
        actorId: 'user-1',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(sectionRepository.applyOrder).not.toHaveBeenCalled();
  });

  it('reorders the questions of a section and audits the previous and the new order', async () => {
    const result = await useCase.execute({
      surveyId: 'survey-1',
      sections: [
        { id: 'sec-resp', questionIds: ['q-r1'] },
        { id: 'sec-proc-1', questionIds: ['q-p2', 'q-p1'] },
        { id: 'sec-proc-2', questionIds: ['q-p3'] },
        { id: 'sec-open', questionIds: ['q-o1'] },
      ],
      actorId: 'user-2',
    });

    expect(questionRepository.applyOrder).toHaveBeenCalledWith(
      [
        { id: 'q-p2', order: 1 },
        { id: 'q-p1', order: 2 },
      ],
      'user-2',
      NOW,
    );
    expect(result.sections[1]?.questions.map((q) => q.id)).toEqual(['q-p2', 'q-p1']);
    expect(auditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        actor: 'user-2',
        action: 'UPDATE',
        entity: 'Survey',
        entityId: 'survey-1',
      }),
    );
  });

  it('reorders the process sections keeping the respondent first and the open section last', async () => {
    const result = await useCase.execute({
      surveyId: 'survey-1',
      sections: [
        { id: 'sec-resp', questionIds: ['q-r1'] },
        { id: 'sec-proc-2', questionIds: ['q-p3'] },
        { id: 'sec-proc-1', questionIds: ['q-p1', 'q-p2'] },
        { id: 'sec-open', questionIds: ['q-o1'] },
      ],
      actorId: 'user-2',
    });

    expect(result.sections.map((s) => s.id)).toEqual([
      'sec-resp',
      'sec-proc-2',
      'sec-proc-1',
      'sec-open',
    ]);
  });

  it('rejects an order that omits or adds sections or questions', async () => {
    await expect(
      useCase.execute({
        surveyId: 'survey-1',
        sections: [
          { id: 'sec-resp', questionIds: ['q-r1'] },
          { id: 'sec-proc-1', questionIds: ['q-p1'] },
          { id: 'sec-proc-2', questionIds: ['q-p3'] },
          { id: 'sec-open', questionIds: ['q-o1'] },
        ],
        actorId: 'user-1',
      }),
    ).rejects.toThrow(InvalidSurveyOrderError);
  });

  it('rejects moving a question to another section', async () => {
    await expect(
      useCase.execute({
        surveyId: 'survey-1',
        sections: [
          { id: 'sec-resp', questionIds: ['q-r1'] },
          { id: 'sec-proc-1', questionIds: ['q-p1', 'q-p3'] },
          { id: 'sec-proc-2', questionIds: ['q-p2'] },
          { id: 'sec-open', questionIds: ['q-o1'] },
        ],
        actorId: 'user-1',
      }),
    ).rejects.toThrow(InvalidSurveyOrderError);
  });

  it('rejects moving the respondent section from the first position', async () => {
    await expect(
      useCase.execute({
        surveyId: 'survey-1',
        sections: [
          { id: 'sec-proc-1', questionIds: ['q-p1', 'q-p2'] },
          { id: 'sec-resp', questionIds: ['q-r1'] },
          { id: 'sec-proc-2', questionIds: ['q-p3'] },
          { id: 'sec-open', questionIds: ['q-o1'] },
        ],
        actorId: 'user-1',
      }),
    ).rejects.toThrow(InvalidSurveyOrderError);
  });

  it('rejects the change when the survey is not a draft', async () => {
    currentSurvey = { ...currentSurvey, status: 'PUBLISHED' };

    await expect(
      useCase.execute({
        surveyId: 'survey-1',
        sections: [
          { id: 'sec-resp', questionIds: ['q-r1'] },
          { id: 'sec-proc-1', questionIds: ['q-p2', 'q-p1'] },
          { id: 'sec-proc-2', questionIds: ['q-p3'] },
          { id: 'sec-open', questionIds: ['q-o1'] },
        ],
        actorId: 'user-1',
      }),
    ).rejects.toThrow(SurveyNotEditableError);
  });

  it('locks the survey before validating the order', async () => {
    const calls: string[] = [];
    surveyRepository.findByIdForUpdate.mockImplementation(async () => {
      calls.push('lock');
      return currentSurvey;
    });
    const listSpy = vi.spyOn(sectionRepository, 'listBySurvey').mockImplementation(async () => {
      calls.push('listSections');
      return currentSections;
    });

    await expect(
      useCase.execute({
        surveyId: 'survey-1',
        sections: [],
        actorId: 'user-1',
      }),
    ).rejects.toThrow(InvalidSurveyOrderError);

    expect(calls).toEqual(['lock', 'listSections']);
    expect(listSpy).toHaveBeenCalledTimes(1);
  });

  it('does not write or audit when the order does not change', async () => {
    await useCase.execute({
      surveyId: 'survey-1',
      sections: [
        { id: 'sec-resp', questionIds: ['q-r1'] },
        { id: 'sec-proc-1', questionIds: ['q-p1', 'q-p2'] },
        { id: 'sec-proc-2', questionIds: ['q-p3'] },
        { id: 'sec-open', questionIds: ['q-o1'] },
      ],
      actorId: 'user-1',
    });

    expect(sectionRepository.applyOrder).not.toHaveBeenCalled();
    expect(questionRepository.applyOrder).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });
});
