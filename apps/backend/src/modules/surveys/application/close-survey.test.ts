import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { SurveyQuestion } from '../domain/entities/survey-question.js';
import type { SurveySection } from '../domain/entities/survey-section.js';
import type { Survey } from '../domain/entities/survey.js';
import { SurveyInvalidTransitionError } from '../domain/errors/survey-invalid-transition-error.js';
import { SurveyLowParticipationError } from '../domain/errors/survey-low-participation-error.js';
import { SurveyNotFoundError } from '../domain/errors/survey-not-found-error.js';
import type { SurveyCatalogReader } from '../domain/ports/survey-catalog-reader.js';
import type { SurveyInvitationRevoker } from '../domain/ports/survey-invitation-revoker.js';
import type { SurveyParticipationReader } from '../domain/ports/survey-participation-reader.js';
import type { SurveyPermissionChecker } from '../domain/ports/survey-permission-checker.js';
import type { SurveyQuestionRepository } from '../domain/ports/survey-question-repository.js';
import type { SurveyRepository } from '../domain/ports/survey-repository.js';
import type { SurveyResultsCalculator } from '../domain/ports/survey-results-calculator.js';
import type { SurveyScaleReader } from '../domain/ports/survey-scale-reader.js';
import type { SurveySectionRepository } from '../domain/ports/survey-section-repository.js';
import { CloseSurveyUseCase } from './close-survey.js';

const RESULTS_SUMMARY = { respondents: 2, items: 3, openQuestions: 1 };

describe('CloseSurveyUseCase (T-035-12, CA2, CA3)', () => {
  const NOW = new Date('2026-12-01T18:00:00.000Z');

  let surveyRepository: MockProxy<SurveyRepository>;
  let sectionRepository: MockProxy<SurveySectionRepository>;
  let questionRepository: MockProxy<SurveyQuestionRepository>;
  let catalogReader: MockProxy<SurveyCatalogReader>;
  let scaleReader: MockProxy<SurveyScaleReader>;
  let participationReader: MockProxy<SurveyParticipationReader>;
  let invitationRevoker: MockProxy<SurveyInvitationRevoker>;
  let resultsCalculator: MockProxy<SurveyResultsCalculator>;
  let permissionChecker: MockProxy<SurveyPermissionChecker>;
  let auditLogger: MockProxy<AuditLogger>;
  let unitOfWork: UnitOfWork;
  let useCase: CloseSurveyUseCase;

  let publishedSurvey: Survey;
  let sections: SurveySection[];
  let questions: SurveyQuestion[];

  beforeEach(() => {
    surveyRepository = mock<SurveyRepository>();
    sectionRepository = mock<SurveySectionRepository>();
    questionRepository = mock<SurveyQuestionRepository>();
    catalogReader = mock<SurveyCatalogReader>();
    scaleReader = mock<SurveyScaleReader>();
    participationReader = mock<SurveyParticipationReader>();
    invitationRevoker = mock<SurveyInvitationRevoker>();
    resultsCalculator = mock<SurveyResultsCalculator>();
    permissionChecker = mock<SurveyPermissionChecker>();
    auditLogger = mock<AuditLogger>();
    unitOfWork = {
      run: async <T>(work: () => Promise<T>): Promise<T> => await work(),
    };

    publishedSurvey = {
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
      updatedBy: 'member-1',
      createdAt: new Date('2026-12-01T10:00:00.000Z'),
      updatedAt: new Date('2026-12-01T12:00:00.000Z'),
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
    surveyRepository.findByIdForUpdate.mockResolvedValue(publishedSurvey);
    participationReader.countAnswered.mockResolvedValue(3);
    invitationRevoker.revokePending.mockResolvedValue(2);
    resultsCalculator.calculate.mockResolvedValue(RESULTS_SUMMARY);
    sectionRepository.listBySurvey.mockResolvedValue(sections);
    questionRepository.listBySurvey.mockResolvedValue(questions);
    catalogReader.findItems.mockResolvedValue([
      { id: 'ag-1', code: 'AG-C01', statement: 'Enunciado AG' },
    ]);
    scaleReader.findByIds.mockResolvedValue([
      { id: 'scale-1', code: 'EVIDENCE_4', name: 'Evidencia 4 niveles' },
    ]);
    auditLogger.log.mockResolvedValue(undefined);

    surveyRepository.transition.mockImplementation(async (input) => ({
      ...publishedSurvey,
      status: 'CLOSED',
      closedAt: input.at,
      closedBy: input.actorId,
      closeReason: input.reason ?? null,
      updatedBy: input.actorId,
      updatedAt: input.at,
    }));

    useCase = new CloseSurveyUseCase({
      surveyRepository,
      sectionRepository,
      questionRepository,
      catalogReader,
      scaleReader,
      participationReader,
      invitationRevoker,
      resultsCalculator,
      permissionChecker,
      unitOfWork,
      auditLogger,
      clock: () => NOW,
    });
  });

  it('closes a published survey when participation meets minimum without a reason', async () => {
    const result = await useCase.execute({
      surveyId: 'survey-1',
      actorId: 'president-1',
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'president-1',
      permission: 'encuesta.cerrar',
      scope: 'GLOBAL',
    });
    expect(result.status).toBe('CLOSED');
    expect(result.closedAt).toBe(NOW.toISOString());
    expect(result.closeReason).toBeNull();
  });

  it('asks for a reason when answers are below the minimum participation', async () => {
    participationReader.countAnswered.mockResolvedValue(2);

    await expect(useCase.execute({ surveyId: 'survey-1', actorId: 'president-1' })).rejects.toThrow(
      SurveyLowParticipationError,
    );

    expect(surveyRepository.transition).not.toHaveBeenCalled();
    expect(invitationRevoker.revokePending).not.toHaveBeenCalled();
    expect(resultsCalculator.calculate).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('revokes pending invitations and calculates results in the same transaction', async () => {
    participationReader.countAnswered.mockResolvedValue(2);
    const callOrder: string[] = [];
    surveyRepository.transition.mockImplementation(async (input) => {
      callOrder.push('transition');
      return {
        ...publishedSurvey,
        status: 'CLOSED',
        closedAt: input.at,
        closedBy: input.actorId,
        closeReason: input.reason ?? null,
        updatedBy: input.actorId,
        updatedAt: input.at,
      };
    });
    invitationRevoker.revokePending.mockImplementation(async () => {
      callOrder.push('revoke');
      return 4;
    });
    resultsCalculator.calculate.mockImplementation(async () => {
      callOrder.push('calculate');
      return RESULTS_SUMMARY;
    });
    auditLogger.log.mockImplementation(async () => {
      callOrder.push('audit');
    });

    const result = await useCase.execute({
      surveyId: 'survey-1',
      actorId: 'president-1',
      reason: '  Cierre por término del cronograma semestral  ',
    });

    expect(callOrder).toEqual(['transition', 'revoke', 'calculate', 'audit']);
    expect(invitationRevoker.revokePending).toHaveBeenCalledWith('survey-1', NOW);
    expect(resultsCalculator.calculate).toHaveBeenCalledWith('survey-1', 'president-1');
    expect(auditLogger.log).toHaveBeenCalledWith({
      actor: 'president-1',
      action: 'STATE_CHANGE',
      entity: 'Survey',
      entityId: 'survey-1',
      before: { status: 'PUBLISHED' },
      after: {
        status: 'CLOSED',
        reason: 'Cierre por término del cronograma semestral',
        answered: 2,
        minParticipation: 3,
        revokedInvitations: 4,
        results: RESULTS_SUMMARY,
      },
    });
    expect(result.status).toBe('CLOSED');
    expect(result.closeReason).toBe('Cierre por término del cronograma semestral');
  });

  it('aborts if revoking pending invitations fails', async () => {
    invitationRevoker.revokePending.mockRejectedValue(new Error('DB error'));

    await expect(useCase.execute({ surveyId: 'survey-1', actorId: 'president-1' })).rejects.toThrow(
      'DB error',
    );

    expect(resultsCalculator.calculate).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('rejects when permission is denied without touching the repository', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(useCase.execute({ surveyId: 'survey-1', actorId: 'member-1' })).rejects.toThrow(
      ForbiddenError,
    );

    expect(surveyRepository.findByIdForUpdate).not.toHaveBeenCalled();
  });

  it('throws SurveyNotFoundError when the survey does not exist', async () => {
    surveyRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(useCase.execute({ surveyId: 'missing', actorId: 'president-1' })).rejects.toThrow(
      SurveyNotFoundError,
    );
  });

  it('rejects closing a survey that is not in PUBLISHED state', async () => {
    surveyRepository.findByIdForUpdate.mockResolvedValue({
      ...publishedSurvey,
      status: 'DRAFT',
    });

    await expect(useCase.execute({ surveyId: 'survey-1', actorId: 'president-1' })).rejects.toThrow(
      SurveyInvalidTransitionError,
    );
  });

  it('revokes and audits once when two closes race', async () => {
    surveyRepository.transition.mockResolvedValue(null);

    await expect(useCase.execute({ surveyId: 'survey-1', actorId: 'president-1' })).rejects.toThrow(
      SurveyInvalidTransitionError,
    );

    expect(invitationRevoker.revokePending).not.toHaveBeenCalled();
    expect(resultsCalculator.calculate).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('validates the DTO before returning it', async () => {
    surveyRepository.transition.mockResolvedValue({
      ...publishedSurvey,
      status: 'INVALID_STATUS' as never,
    });

    await expect(
      useCase.execute({ surveyId: 'survey-1', actorId: 'president-1' }),
    ).rejects.toThrow();
  });
});
