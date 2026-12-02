import { Router, type RequestHandler } from 'express';
import type { AuditLogger } from '../../shared/audit/audit-logger.js';
import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import type { UnitOfWork } from '../../shared/unit-of-work/unit-of-work.js';
import { CloseSurveyUseCase } from './application/close-survey.js';
import { CreateSurveyFromTemplateUseCase } from './application/create-survey-from-template.js';
import { EditSurveyQuestionUseCase } from './application/edit-survey-question.js';
import { ExpireOverdueInvitationsUseCase } from './application/expire-overdue-invitations.js';
import { ListSessionSurveysUseCase } from './application/list-session-surveys.js';
import { PublishSurveyUseCase } from './application/publish-survey.js';
import { ReorderSurveyQuestionsUseCase } from './application/reorder-survey-questions.js';
import type { SurveyInvitationRevoker } from './domain/ports/survey-invitation-revoker.js';
import type { SurveyParticipationReader } from './domain/ports/survey-participation-reader.js';
import type { SurveyPermissionChecker } from './domain/ports/survey-permission-checker.js';
import type { SurveyResultsCalculator } from './domain/ports/survey-results-calculator.js';
import { EmptySurveyParticipationReader } from './infrastructure/empty/empty-survey-participation-reader.js';
import { EmptySurveyResultsCalculator } from './infrastructure/empty/empty-survey-results-calculator.js';
import { SurveysController } from './infrastructure/http/surveys.controller.js';
import {
  createSessionSurveysRouter,
  createSurveyQuestionsRouter,
  createSurveysRouter,
  type SurveyRoutePermissionScope,
} from './infrastructure/http/surveys.routes.js';
import {
  ParameterMinParticipationProvider,
  type MinParticipationParameterResolver,
} from './infrastructure/prisma/parameter-min-participation-provider.js';
import { PrismaInvitationRepository } from './infrastructure/prisma/prisma-invitation-repository.js';
import { PrismaSurveyCatalogReader } from './infrastructure/prisma/prisma-survey-catalog-reader.js';
import { PrismaSurveyInvitationRevoker } from './infrastructure/prisma/prisma-survey-invitation-revoker.js';
import { PrismaSurveyProcessExecutionReader } from './infrastructure/prisma/prisma-survey-process-execution-reader.js';
import { PrismaSurveyQuestionRepository } from './infrastructure/prisma/prisma-survey-question-repository.js';
import { PrismaSurveyRepository } from './infrastructure/prisma/prisma-survey-repository.js';
import { PrismaSurveyScaleReader } from './infrastructure/prisma/prisma-survey-scale-reader.js';
import { PrismaSurveySectionRepository } from './infrastructure/prisma/prisma-survey-section-repository.js';
import { PrismaSurveySessionReader } from './infrastructure/prisma/prisma-survey-session-reader.js';
import { PrismaSurveyTemplateReader } from './infrastructure/prisma/prisma-survey-template-reader.js';
import {
  InvitationExpiryScheduler,
  type InvitationExpiryLogger,
} from './infrastructure/scheduler/invitation-expiry-scheduler.js';

export interface SurveysModuleDependencies {
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly dbProvider: DbProvider;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: SurveyRoutePermissionScope,
  ) => RequestHandler;
  readonly permissionChecker: SurveyPermissionChecker;
  readonly minParticipationResolver: MinParticipationParameterResolver;
  readonly participationReader?: SurveyParticipationReader;
  readonly invitationRevoker?: SurveyInvitationRevoker;
  readonly resultsCalculator?: SurveyResultsCalculator;
  readonly clock?: () => Date;
}

export interface SurveysModuleRouters {
  readonly sessionSurveys: Router;
  readonly surveyQuestions: Router;
  readonly surveys: Router;
}

export function createSurveysModule(deps?: SurveysModuleDependencies): SurveysModuleRouters {
  if (!deps) {
    return { sessionSurveys: Router(), surveyQuestions: Router(), surveys: Router() };
  }

  const surveyRepository = new PrismaSurveyRepository(deps.dbProvider);
  const sectionRepository = new PrismaSurveySectionRepository(deps.dbProvider);
  const questionRepository = new PrismaSurveyQuestionRepository(deps.dbProvider);
  const sessionReader = new PrismaSurveySessionReader(deps.dbProvider);
  const executionReader = new PrismaSurveyProcessExecutionReader(deps.dbProvider);
  const catalogReader = new PrismaSurveyCatalogReader(deps.dbProvider);
  const templateReader = new PrismaSurveyTemplateReader(deps.dbProvider);
  const scaleReader = new PrismaSurveyScaleReader(deps.dbProvider);
  const minParticipationProvider = new ParameterMinParticipationProvider(
    deps.minParticipationResolver,
  );

  const createSurveyFromTemplateUseCase = new CreateSurveyFromTemplateUseCase({
    surveyRepository,
    sectionRepository,
    questionRepository,
    sessionReader,
    executionReader,
    catalogReader,
    templateReader,
    scaleReader,
    minParticipationProvider,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const listSessionSurveysUseCase = new ListSessionSurveysUseCase({
    surveyRepository,
    sectionRepository,
    questionRepository,
    sessionReader,
    catalogReader,
    scaleReader,
    permissionChecker: deps.permissionChecker,
  });

  const editSurveyQuestionUseCase = new EditSurveyQuestionUseCase({
    surveyRepository,
    sectionRepository,
    questionRepository,
    catalogReader,
    scaleReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const reorderSurveyQuestionsUseCase = new ReorderSurveyQuestionsUseCase({
    surveyRepository,
    sectionRepository,
    questionRepository,
    catalogReader,
    scaleReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const invitationRepository = new PrismaInvitationRepository(deps.dbProvider);
  const participationReader = deps.participationReader ?? new EmptySurveyParticipationReader();
  const invitationRevoker =
    deps.invitationRevoker ?? new PrismaSurveyInvitationRevoker(invitationRepository);
  const resultsCalculator = deps.resultsCalculator ?? new EmptySurveyResultsCalculator();

  const publishSurveyUseCase = new PublishSurveyUseCase({
    surveyRepository,
    sectionRepository,
    questionRepository,
    catalogReader,
    scaleReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const closeSurveyUseCase = new CloseSurveyUseCase({
    surveyRepository,
    sectionRepository,
    questionRepository,
    catalogReader,
    scaleReader,
    participationReader,
    invitationRevoker,
    resultsCalculator,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const controller = new SurveysController({
    createSurveyFromTemplateUseCase,
    listSessionSurveysUseCase,
    editSurveyQuestionUseCase,
    reorderSurveyQuestionsUseCase,
    publishSurveyUseCase,
    closeSurveyUseCase,
  });

  return {
    sessionSurveys: createSessionSurveysRouter({
      controller,
      authenticate: deps.authenticate,
      requirePermission: deps.requirePermission,
    }),
    surveyQuestions: createSurveyQuestionsRouter({
      controller,
      authenticate: deps.authenticate,
      requirePermission: deps.requirePermission,
    }),
    surveys: createSurveysRouter({
      controller,
      authenticate: deps.authenticate,
      requirePermission: deps.requirePermission,
    }),
  };
}

export interface CreateInvitationExpiryJobDependencies {
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly dbProvider: DbProvider;
  readonly logger: InvitationExpiryLogger;
  readonly clock?: () => Date;
}

export function createInvitationExpiryJob(
  deps: CreateInvitationExpiryJobDependencies,
): InvitationExpiryScheduler {
  const invitationRepository = new PrismaInvitationRepository(deps.dbProvider);
  const useCase = new ExpireOverdueInvitationsUseCase({
    invitationRepository,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  return new InvitationExpiryScheduler({
    runSweep: () => useCase.execute(),
    logger: deps.logger,
  });
}

export * from './domain/entities/survey-question.js';
export * from './domain/entities/survey-section.js';
export * from './domain/entities/survey.js';
export * from './domain/errors/index.js';
export * from './domain/policies/standard-questions.js';
export * from './domain/policies/survey-generator.js';
export * from './domain/policies/survey-order.js';
export * from './domain/policies/survey-process-rules.js';
export * from './domain/policies/survey-publication-readiness.js';
export * from './domain/policies/survey-question-rules.js';
export * from './domain/policies/survey-state-machine.js';
export * from './domain/ports/index.js';
export * from './application/close-survey.js';
export * from './application/close-survey.types.js';
export * from './application/create-survey-from-template.js';
export * from './application/create-survey-from-template.types.js';
export * from './application/edit-survey-question.js';
export * from './application/edit-survey-question.types.js';
export * from './application/list-session-surveys.js';
export * from './application/list-session-surveys.types.js';
export * from './application/publish-survey.js';
export * from './application/publish-survey.types.js';
export * from './application/reorder-survey-questions.js';
export * from './application/reorder-survey-questions.types.js';
export * from './application/survey-dto.js';
export * from './infrastructure/http/surveys.controller.js';
export * from './infrastructure/http/surveys.routes.js';
