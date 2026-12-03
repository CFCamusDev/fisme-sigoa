import { Router, type RequestHandler } from 'express';
import type { AuditLogger } from '../../shared/audit/audit-logger.js';
import type { LogoUrlResolver } from '../../shared/branding/logo-url-resolver.js';
import type { EmailSender } from '../../shared/email/email-sender.js';
import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import type { UnitOfWork } from '../../shared/unit-of-work/unit-of-work.js';
import { CalculateSurveyResultsUseCase } from './application/calculate-survey-results.js';
import { CloseSurveyUseCase } from './application/close-survey.js';
import { StoreSurveyResultsCalculator } from './application/store-survey-results.js';
import { CreateSurveyFromTemplateUseCase } from './application/create-survey-from-template.js';
import { EditSurveyQuestionUseCase } from './application/edit-survey-question.js';
import { ExpireOverdueInvitationsUseCase } from './application/expire-overdue-invitations.js';
import { ListSessionSurveysUseCase } from './application/list-session-surveys.js';
import { GetSurveyParticipationUseCase } from './application/get-survey-participation.js';
import { ListSurveyInvitationsUseCase } from './application/list-survey-invitations.js';
import { PublishSurveyUseCase } from './application/publish-survey.js';
import { ReorderSurveyQuestionsUseCase } from './application/reorder-survey-questions.js';
import { ResendPendingInvitationsUseCase } from './application/resend-pending-invitations.js';
import { RevokeInvitationUseCase } from './application/revoke-invitation.js';
import { SendInvitationsUseCase } from './application/send-invitations.js';
import { SetSessionLinkUseCase } from './application/set-session-link.js';
import { GetPublicSurveyUseCase } from './application/use-cases/get-public-survey.js';
import { RespondBySessionLinkUseCase } from './application/use-cases/respond-by-session-link.js';
import { RespondByTokenUseCase } from './application/use-cases/respond-by-token.js';
import { DEFAULT_INVITATION_TOKEN_DAYS } from './domain/policies/invitation-token.js';
import type { InvitationMailer } from './domain/ports/invitation-mailer.js';
import type { SurveyInvitationRevoker } from './domain/ports/survey-invitation-revoker.js';
import type { SurveyParticipationReader } from './domain/ports/survey-participation-reader.js';
import type { SurveyPermissionChecker } from './domain/ports/survey-permission-checker.js';
import type { SurveyResultsCalculator } from './domain/ports/survey-results-calculator.js';
import {
  EmailInvitationMailer,
  type InvitationMailerLogger,
} from './infrastructure/email/email-invitation-mailer.js';
import { PublicSurveysController } from './infrastructure/http/public-surveys.controller.js';
import { createPublicSurveysRouter } from './infrastructure/http/public-surveys.routes.js';
import { SurveysController } from './infrastructure/http/surveys.controller.js';
import {
  createInvitationsRouter,
  createSessionSurveysRouter,
  createSurveyQuestionsRouter,
  createSurveysRouter,
  type SurveyRoutePermissionScope,
} from './infrastructure/http/surveys.routes.js';
import {
  ParameterInvitationTtlProvider,
  type InvitationTtlParameterResolver,
} from './infrastructure/prisma/parameter-invitation-ttl-provider.js';
import {
  ParameterMinParticipationProvider,
  type MinParticipationParameterResolver,
} from './infrastructure/prisma/parameter-min-participation-provider.js';
import { PrismaInvitationRecipientReader } from './infrastructure/prisma/prisma-invitation-recipient-reader.js';
import { PrismaInvitationRepository } from './infrastructure/prisma/prisma-invitation-repository.js';
import { PrismaPublicSurveyReader } from './infrastructure/prisma/prisma-public-survey-reader.js';
import { PrismaResponseItemRepository } from './infrastructure/prisma/prisma-response-item-repository.js';
import { PrismaSurveyCatalogReader } from './infrastructure/prisma/prisma-survey-catalog-reader.js';
import { PrismaSurveyInvitationRevoker } from './infrastructure/prisma/prisma-survey-invitation-revoker.js';
import { PrismaSurveyParticipationReader } from './infrastructure/prisma/prisma-survey-participation-reader.js';
import { PrismaSurveyParticipationSummaryReader } from './infrastructure/prisma/prisma-survey-participation-summary-reader.js';
import { PrismaSurveyProcessExecutionReader } from './infrastructure/prisma/prisma-survey-process-execution-reader.js';
import { PrismaSurveyQuestionRepository } from './infrastructure/prisma/prisma-survey-question-repository.js';
import { PrismaSurveyRepository } from './infrastructure/prisma/prisma-survey-repository.js';
import { PrismaSurveyRespondentReader } from './infrastructure/prisma/prisma-survey-respondent-reader.js';
import { PrismaSurveyResultsDataReader } from './infrastructure/prisma/prisma-survey-results-data-reader.js';
import { PrismaSurveyResultsRepository } from './infrastructure/prisma/prisma-survey-results-repository.js';
import { PrismaSurveyResponseRepository } from './infrastructure/prisma/prisma-survey-response-repository.js';
import { PrismaSurveyScaleReader } from './infrastructure/prisma/prisma-survey-scale-reader.js';
import { PrismaSurveySectionRepository } from './infrastructure/prisma/prisma-survey-section-repository.js';
import { PrismaSurveySessionLinkRepository } from './infrastructure/prisma/prisma-survey-session-link-repository.js';
import { PrismaSurveySessionReader } from './infrastructure/prisma/prisma-survey-session-reader.js';
import { PrismaSurveyTemplateReader } from './infrastructure/prisma/prisma-survey-template-reader.js';
import {
  InvitationExpiryScheduler,
  type InvitationExpiryLogger,
} from './infrastructure/scheduler/invitation-expiry-scheduler.js';
import { RandomInvitationTokenGenerator } from './infrastructure/security/random-invitation-token-generator.js';
import { RandomSessionLinkTokenGenerator } from './infrastructure/security/random-session-link-token-generator.js';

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
  readonly invitationTtlResolver?: InvitationTtlParameterResolver;
  readonly emailSender?: EmailSender;
  readonly logoUrlResolver?: LogoUrlResolver;
  readonly publicAppUrl?: string;
  readonly invitationMailer?: InvitationMailer;
  readonly logger?: InvitationMailerLogger;
  readonly participationReader?: SurveyParticipationReader;
  readonly invitationRevoker?: SurveyInvitationRevoker;
  readonly resultsCalculator?: SurveyResultsCalculator;
  readonly publicRateLimiter?: RequestHandler;
  readonly clock?: () => Date;
}

export interface SurveysModuleRouters {
  readonly sessionSurveys: Router;
  readonly surveyQuestions: Router;
  readonly surveys: Router;
  readonly invitations: Router;
  readonly publicSurveys: Router;
}

export function createSurveysModule(deps?: SurveysModuleDependencies): SurveysModuleRouters {
  if (!deps) {
    return {
      sessionSurveys: Router(),
      surveyQuestions: Router(),
      surveys: Router(),
      invitations: Router(),
      publicSurveys: Router(),
    };
  }

  const surveyRepository = new PrismaSurveyRepository(deps.dbProvider);
  const sectionRepository = new PrismaSurveySectionRepository(deps.dbProvider);
  const questionRepository = new PrismaSurveyQuestionRepository(deps.dbProvider);
  const sessionReader = new PrismaSurveySessionReader(deps.dbProvider);
  const executionReader = new PrismaSurveyProcessExecutionReader(deps.dbProvider);
  const catalogReader = new PrismaSurveyCatalogReader(deps.dbProvider);
  const templateReader = new PrismaSurveyTemplateReader(deps.dbProvider);
  const scaleReader = new PrismaSurveyScaleReader(deps.dbProvider);
  const sessionLinkRepository = new PrismaSurveySessionLinkRepository(deps.dbProvider);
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
    sessionLinkRepository,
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
  const recipientReader = new PrismaInvitationRecipientReader(deps.dbProvider);
  const tokenGenerator = new RandomInvitationTokenGenerator();
  const ttlProvider = new ParameterInvitationTtlProvider(
    deps.invitationTtlResolver ?? {
      resolveAt: async () => ({ TOKEN_DIAS: DEFAULT_INVITATION_TOKEN_DAYS }),
    },
  );
  const invitationMailer: InvitationMailer =
    deps.invitationMailer ??
    (deps.emailSender && deps.logoUrlResolver
      ? new EmailInvitationMailer({
          emailSender: deps.emailSender,
          logoUrlResolver: deps.logoUrlResolver,
          publicAppUrl: deps.publicAppUrl ?? 'http://localhost:5173',
          logger: deps.logger,
        })
      : {
          sendBatch: async (items) =>
            items.map((item) => ({ tokenHash: item.tokenHash, sent: false })),
        });
  const participationReader =
    deps.participationReader ?? new PrismaSurveyParticipationReader(deps.dbProvider);
  const invitationRevoker =
    deps.invitationRevoker ?? new PrismaSurveyInvitationRevoker(invitationRepository);
  const resultsDataReader = new PrismaSurveyResultsDataReader(deps.dbProvider);
  const resultsRepository = new PrismaSurveyResultsRepository(deps.dbProvider);
  const resultsCalculator =
    deps.resultsCalculator ??
    new StoreSurveyResultsCalculator({
      surveyRepository,
      dataReader: resultsDataReader,
      resultsRepository,
      clock: deps.clock,
    });

  const sendInvitationsUseCase = new SendInvitationsUseCase({
    surveyRepository,
    invitationRepository,
    recipientReader,
    tokenGenerator,
    ttlProvider,
    invitationMailer,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const resendPendingInvitationsUseCase = new ResendPendingInvitationsUseCase({
    surveyRepository,
    invitationRepository,
    recipientReader,
    tokenGenerator,
    ttlProvider,
    invitationMailer,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const revokeInvitationUseCase = new RevokeInvitationUseCase({
    invitationRepository,
    surveyRepository,
    recipientReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });

  const listSurveyInvitationsUseCase = new ListSurveyInvitationsUseCase({
    surveyRepository,
    invitationRepository,
    permissionChecker: deps.permissionChecker,
    clock: deps.clock,
  });

  const getSurveyParticipationUseCase = new GetSurveyParticipationUseCase({
    surveyRepository,
    summaryReader: new PrismaSurveyParticipationSummaryReader(deps.dbProvider),
    permissionChecker: deps.permissionChecker,
    clock: deps.clock,
  });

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

  const setSessionLinkUseCase = new SetSessionLinkUseCase({
    surveyRepository,
    sessionLinkRepository,
    tokenGenerator: new RandomSessionLinkTokenGenerator(),
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    publicBaseUrl: deps.publicAppUrl ?? 'http://localhost:5173',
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

  const calculateSurveyResultsUseCase = new CalculateSurveyResultsUseCase({
    surveyRepository,
    resultsRepository,
    dataReader: resultsDataReader,
    permissionChecker: deps.permissionChecker,
    clock: deps.clock,
  });

  const controller = new SurveysController({
    createSurveyFromTemplateUseCase,
    listSessionSurveysUseCase,
    editSurveyQuestionUseCase,
    reorderSurveyQuestionsUseCase,
    publishSurveyUseCase,
    closeSurveyUseCase,
    setSessionLinkUseCase,
    sendInvitationsUseCase,
    resendPendingInvitationsUseCase,
    revokeInvitationUseCase,
    listSurveyInvitationsUseCase,
    getSurveyParticipationUseCase,
    calculateSurveyResultsUseCase,
  });

  const publicUseCases = createPublicSurveyUseCases({
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    dbProvider: deps.dbProvider,
    clock: deps.clock,
  });

  const publicController = new PublicSurveysController(publicUseCases);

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
    invitations: createInvitationsRouter({
      controller,
      authenticate: deps.authenticate,
      requirePermission: deps.requirePermission,
    }),
    publicSurveys: createPublicSurveysRouter({
      controller: publicController,
      rateLimiter: deps.publicRateLimiter,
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

export interface PublicSurveyUseCases {
  readonly getPublicSurveyUseCase: GetPublicSurveyUseCase;
  readonly respondByTokenUseCase: RespondByTokenUseCase;
  readonly respondBySessionLinkUseCase: RespondBySessionLinkUseCase;
}

export function createPublicSurveyUseCases(deps: {
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly dbProvider: DbProvider;
  readonly clock?: () => Date;
}): PublicSurveyUseCases {
  const surveyRepository = new PrismaSurveyRepository(deps.dbProvider);
  const invitationRepository = new PrismaInvitationRepository(deps.dbProvider);
  const sessionLinkRepository = new PrismaSurveySessionLinkRepository(deps.dbProvider);
  const publicSurveyReader = new PrismaPublicSurveyReader(deps.dbProvider);
  const surveyResponseRepository = new PrismaSurveyResponseRepository(deps.dbProvider);
  const responseItemRepository = new PrismaResponseItemRepository(deps.dbProvider);
  const surveyRespondentReader = new PrismaSurveyRespondentReader(deps.dbProvider);
  const invitationTokenGenerator = new RandomInvitationTokenGenerator();
  const sessionLinkTokenGenerator = new RandomSessionLinkTokenGenerator();

  return {
    getPublicSurveyUseCase: new GetPublicSurveyUseCase({
      invitationRepository,
      invitationTokenGenerator,
      sessionLinkRepository,
      sessionLinkTokenGenerator,
      surveyRepository,
      publicSurveyReader,
      now: deps.clock,
    }),
    respondByTokenUseCase: new RespondByTokenUseCase({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      invitationRepository,
      invitationTokenGenerator,
      surveyRepository,
      publicSurveyReader,
      surveyResponseRepository,
      responseItemRepository,
      now: deps.clock,
    }),
    respondBySessionLinkUseCase: new RespondBySessionLinkUseCase({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      sessionLinkRepository,
      sessionLinkTokenGenerator,
      surveyRepository,
      surveyRespondentReader,
      publicSurveyReader,
      surveyResponseRepository,
      responseItemRepository,
      invitationRepository,
      now: deps.clock,
    }),
  };
}

export * from './domain/entities/survey-question.js';
export * from './domain/entities/survey-section.js';
export * from './domain/entities/survey.js';
export * from './domain/entities/survey-response.js';
export * from './domain/entities/response-item.js';
export * from './domain/errors/index.js';
export * from './domain/policies/standard-questions.js';
export * from './domain/policies/survey-generator.js';
export * from './domain/policies/survey-order.js';
export * from './domain/policies/survey-process-rules.js';
export * from './domain/policies/survey-publication-readiness.js';
export * from './domain/policies/survey-question-rules.js';
export * from './domain/policies/survey-state-machine.js';
export * from './domain/policies/response-uniqueness.js';
export * from './domain/policies/respondent-eligibility.js';
export * from './domain/policies/survey-answers-validation.js';
export * from './domain/ports/index.js';
export * from './application/use-cases/get-public-survey.js';
export * from './application/use-cases/respond-by-token.js';
export * from './application/use-cases/respond-by-session-link.js';
export * from './application/calculate-survey-results.js';
export * from './application/calculate-survey-results.types.js';
export * from './application/close-survey.js';
export * from './application/store-survey-results.js';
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
export * from './infrastructure/prisma/prisma-execution-board-surveys-reader.js';
export * from './infrastructure/prisma/prisma-surveys-closed-precondition-provider.js';
export * from './infrastructure/http/surveys.controller.js';
export * from './infrastructure/http/surveys.routes.js';
export * from './infrastructure/http/public-surveys.controller.js';
export * from './infrastructure/http/public-surveys.routes.js';
