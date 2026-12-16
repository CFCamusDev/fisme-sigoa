import type { Express } from 'express';
import { createSessionEvidenceFreezeChecker } from './session-evidence-freeze-adapter.js';
import { AppError, ConflictError } from './shared/errors/app-error.js';
import type { AuditLogger } from './shared/audit/audit-logger.js';
import type { UnitOfWork } from './shared/unit-of-work/unit-of-work.js';
import type { DbProvider } from './shared/prisma/prisma-unit-of-work.js';
import type { Env } from './config/env.js';
import { createLogger, type Logger } from './shared/logger/logger.js';
import { createRateLimiter } from './shared/middleware/rate-limit.js';
import { createFileStorage } from './shared/storage/create-file-storage.js';
import type { FileStorage } from './shared/storage/file-storage.js';
import {
  createEmailSender,
  type EmailSender,
  type EmailSenderLogger,
} from './shared/email/index.js';
import { LogoUrlResolver } from './shared/branding/logo-url-resolver.js';
import { PuppeteerPdfGenerator, type PdfGenerator } from './shared/pdf/index.js';
import {
  createAuthModule,
  createAuthServices,
  EmailPasswordResetSender,
  type DetachedTaskRunner,
} from './modules/auth/index.js';
import {
  createAuthorizationServices,
  createMePermissionsModule,
  createPermissionsModule,
  createRolesModule,
  createUserAccessModule,
} from './modules/authorization/index.js';
import {
  createCatalogActivationSubscriber,
  createCatalogVersionsModule,
} from './modules/catalog/index.js';
import {
  createResolutionsModule,
  PrismaResolutionApprovedPreconditionProvider,
  type ResolutionApprovedSubscriber,
} from './modules/resolutions/index.js';
import {
  createAnnexesModule,
  createGenerateAnnexPdfUseCase,
  createTemplatesModule,
} from './modules/templates/index.js';
import {
  createStakeholderListsModule,
  createStakeholdersModule,
} from './modules/stakeholders/index.js';
import { createStakeholderAnnexPdfGenerator } from './stakeholder-annex-pdf-adapter.js';
import { createMinutesPdfGenerator } from './minutes-pdf-adapter.js';
import { createAlignmentMatrixPdfGenerator } from './alignment-matrix-pdf-adapter.js';
import { createAnnex11PdfGenerator } from './annex-11-pdf-adapter.js';
import { createImprovementAnnexPdfGenerator } from './improvement-annex-pdf-adapter.js';
import {
  createProcessesModule,
  PrismaSchedulePreconditionProvider,
  type ExecutionPreconditionProvider,
} from './modules/processes/index.js';
import { createQualityCommitteeModule } from './modules/quality-committee/index.js';
import {
  createAcademicModule,
  createCourseOfferingModule,
  createEnrollmentModule,
} from './modules/academic/index.js';
import {
  createCourseMeasurementModule,
  createInstrumentModule,
  createMeasurementModule,
  PrismaCourseOfferingOwnershipResolver,
  createPlanAssessmentModule,
  type MeasurementParametersReader,
  type MeasurementThresholdReader,
  type PlanAssessmentDefaultsReader,
} from './modules/measurement/index.js';
import {
  ImprovementController,
  ImprovementPlansController,
  createExportImprovementPlanAnnexUseCase,
  createImprovementModule,
  createImprovementPlansRouter,
  createImprovementRouter,
  PrismaImprovementActionOwnershipResolver,
} from './modules/improvement/index.js';
import { createDashboardPermissionChecker } from './dashboard-scope-adapter.js';
import { createOnboardingGrantsReader } from './onboarding-grants-adapter.js';
import {
  type AuditChainVerifierPort,
  AuditController,
  createAuditRouter,
  createAuditoriaModule,
} from './modules/auditoria/index.js';
import { createPrismaAuditServices } from './shared/prisma/create-prisma-audit-services.js';
import {
  DashboardController,
  OnboardingProgressController,
  createDashboardRouter,
  createOnboardingProgressRouter,
  createReportesModule,
} from './modules/reportes/index.js';
import {
  ResultsController,
  createResultsModule,
  createResultsRouter,
} from './modules/results/index.js';
import {
  BackupsController,
  FsBackupFileStore,
  PgDumpBackupRunner,
  createBackupsModule,
  createBackupsRouter,
  type BackupFileStore,
  type BackupJobScheduler,
  type BackupRunner,
} from './modules/backups/index.js';
import {
  createSessionsModule,
  PrismaExecutionBoardSessionsReader,
} from './modules/sessions/index.js';
import { createMinutesModule } from './modules/minutes/index.js';
import {
  PrismaExecutionBoardSurveysReader,
  PrismaSurveysClosedPreconditionProvider,
  createSurveysModule,
} from './modules/surveys/index.js';
import { createUsersModule, EmailActivationSender } from './modules/users/index.js';
import {
  LoginAttemptsParameterProvider,
  ParameterResolver,
  PrismaParameterRepository,
  PrismaSemesterRepository,
  createParametersModule,
  createParameterValuesModule,
  createResponseScalesModule,
  createSemestersModule,
} from './modules/parameters/index.js';

export interface AppRoutesDependencies {
  unitOfWork: UnitOfWork;
  auditLogger: AuditLogger;
  dbProvider: DbProvider;
  env: Env;
  emailSender?: EmailSender;
  fileStorage?: FileStorage;
  pdfGenerator?: PdfGenerator;
  /** Suscriptores de `ResolutionApproved` (HU-016 registra el suyo aquí, D6 del tramo 2 de HU-048). */
  resolutionApprovedSubscribers?: readonly ResolutionApprovedSubscriber[];
  processPreconditionProviders?: readonly ExecutionPreconditionProvider[];
  logger?: Logger;
  clock?: () => Date;
  detachedTaskRunner?: DetachedTaskRunner;
  /** Verificador de la cadena de auditoría (HU-071); por defecto se arma sobre `dbProvider`. */
  auditChainVerifier?: AuditChainVerifierPort;
  /** Adaptadores de backups (HU-072); por defecto `pg_dump` y el sistema de archivos de `BACKUP_DIR`. */
  backupRunner?: BackupRunner;
  backupFileStore?: BackupFileStore;
  backupJobScheduler?: BackupJobScheduler;
  permissionCache?: {
    ttlMs?: number;
    maxEntries?: number;
  };
}

export function setupAppRoutes(app: Express, deps: AppRoutesDependencies): void {
  const publicAppUrl = deps.env.APP_PUBLIC_URL ?? 'http://localhost:5173';
  if (deps.env.NODE_ENV === 'production' && !deps.env.APP_PUBLIC_URL) {
    throw new Error('APP_PUBLIC_URL es obligatorio en entorno de producción');
  }

  const authServices = createAuthServices({
    dbProvider: deps.dbProvider,
    env: deps.env,
    clock: deps.clock,
  });

  const authorizationServices = createAuthorizationServices({
    dbProvider: deps.dbProvider,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    logger: deps.logger,
    permissionCache: deps.permissionCache,
    ownershipResolvers: [
      new PrismaCourseOfferingOwnershipResolver(deps.dbProvider),
      new PrismaImprovementActionOwnershipResolver(deps.dbProvider),
    ],
  });

  const emailSender =
    deps.emailSender ?? createEmailSender(deps.env, deps.logger as EmailSenderLogger | undefined);

  const logoUrlResolver = new LogoUrlResolver(publicAppUrl);

  const activationEmailSender = new EmailActivationSender({
    emailSender,
    logoUrlResolver,
    publicAppUrl,
  });

  const passwordResetEmailSender = new EmailPasswordResetSender({
    emailSender,
    logoUrlResolver,
    publicAppUrl,
  });

  const parameterResolver = new ParameterResolver({
    parameterReader: new PrismaParameterRepository(deps.dbProvider),
    semesterReader: new PrismaSemesterRepository(deps.dbProvider),
  });

  // LOGIN_INTENTOS (RF-011): `auth` consulta el parámetro vigente por el puerto de login.
  const maxFailedAttemptsProvider = new LoginAttemptsParameterProvider({
    resolver: parameterResolver,
    fallbackMaxFailedAttempts: deps.env.AUTH_MAX_FAILED_ATTEMPTS,
    clock: deps.clock,
    logger: deps.logger,
  });

  app.use(
    '/auth',
    createAuthModule({
      ...deps,
      maxFailedAttemptsProvider,
      passwordResetEmailSender,
      detachedTaskRunner: deps.detachedTaskRunner,
    }),
  );
  app.use(
    '/roles',
    createRolesModule({
      authenticate: authServices.authenticate,
      services: authorizationServices,
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
    }),
  );
  app.use(
    '/permissions',
    createPermissionsModule({
      authenticate: authServices.authenticate,
      services: authorizationServices,
      dbProvider: deps.dbProvider,
    }),
  );
  app.use(
    '/me',
    createMePermissionsModule({
      authenticate: authServices.authenticate,
      services: authorizationServices,
    }),
  );
  app.use(
    '/users',
    createUsersModule({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
      permissionChecker: authorizationServices.authorizer,
      userRoleGateway: authorizationServices.userRoleGateway,
      activationTokenIssuer: authServices.activationTokenIssuer,
      activationEmailSender,
      logger: deps.logger,
      clock: deps.clock,
    }),
  );
  app.use(
    '/users',
    createUserAccessModule({
      authenticate: authServices.authenticate,
      services: authorizationServices,
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
    }),
  );
  app.use(
    '/program',
    createParametersModule({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
      permissionChecker: authorizationServices.authorizer,
      logger: deps.logger,
      clock: deps.clock,
    }),
  );
  app.use(
    '/parameters',
    createParameterValuesModule({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
      permissionChecker: authorizationServices.authorizer,
      logger: deps.logger,
      clock: deps.clock,
    }),
  );
  app.use(
    '/semesters',
    createSemestersModule({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
      permissionChecker: authorizationServices.authorizer,
      logger: deps.logger,
      clock: deps.clock,
    }),
  );
  app.use(
    '/response-scales',
    createResponseScalesModule({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
      permissionChecker: authorizationServices.authorizer,
      logger: deps.logger,
      clock: deps.clock,
    }),
  );
  app.use(
    '/catalog-versions',
    createCatalogVersionsModule({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
      permissionChecker: authorizationServices.authorizer,
      clock: deps.clock,
    }),
  );
  const improvementModule = createImprovementModule({
    dbProvider: deps.dbProvider,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    permissionChecker: authorizationServices.authorizer,
    clock: deps.clock,
  });
  const fileStorage = deps.fileStorage ?? createFileStorage(deps.env);
  app.use(
    '/resolutions',
    createResolutionsModule({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
      permissionChecker: authorizationServices.authorizer,
      fileStorage,
      resolutionApprovedSubscribers: [
        createCatalogActivationSubscriber({
          unitOfWork: deps.unitOfWork,
          auditLogger: deps.auditLogger,
          dbProvider: deps.dbProvider,
          permissionChecker: authorizationServices.authorizer,
          clock: deps.clock,
        }),
        improvementModule.resolutionApprovedSubscriber,
        ...(deps.resolutionApprovedSubscribers ?? []),
      ],
      logger: deps.logger,
      clock: deps.clock,
    }),
  );
  const pdfGenerator = deps.pdfGenerator ?? new PuppeteerPdfGenerator({ logger: deps.logger });
  const generateAnnexPdfUseCase = createGenerateAnnexPdfUseCase({
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    dbProvider: deps.dbProvider,
    permissionChecker: authorizationServices.authorizer,
    pdfGenerator,
    clock: deps.clock,
  });
  const stakeholderAnnexPdfGenerator = createStakeholderAnnexPdfGenerator(generateAnnexPdfUseCase);
  app.use(
    '/templates',
    createTemplatesModule({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
      permissionChecker: authorizationServices.authorizer,
      pdfGenerator,
      clock: deps.clock,
    }),
  );
  app.use(
    '/annexes',
    createAnnexesModule({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
      permissionChecker: authorizationServices.authorizer,
      pdfGenerator,
      generateAnnexPdfUseCase,
      clock: deps.clock,
    }),
  );
  app.use(
    '/stakeholders',
    createStakeholdersModule({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
      permissionChecker: authorizationServices.authorizer,
      clock: deps.clock,
    }),
  );
  app.use(
    '/stakeholder-lists',
    createStakeholderListsModule({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
      permissionChecker: authorizationServices.authorizer,
      annexPdfGenerator: stakeholderAnnexPdfGenerator,
      clock: deps.clock,
    }),
  );
  const boardSessionsReader = new PrismaExecutionBoardSessionsReader(deps.dbProvider);
  const boardSurveysReader = new PrismaExecutionBoardSurveysReader(deps.dbProvider);
  const processPreconditionProviders = deps.processPreconditionProviders ?? [
    new PrismaSchedulePreconditionProvider(deps.dbProvider),
    new PrismaResolutionApprovedPreconditionProvider(deps.dbProvider),
    new PrismaSurveysClosedPreconditionProvider(deps.dbProvider),
  ];
  const processesModule = createProcessesModule({
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    dbProvider: deps.dbProvider,
    authenticate: authServices.authenticate,
    requirePermission: authorizationServices.requirePermission,
    permissionChecker: authorizationServices.authorizer,
    boardSessionsReader,
    boardSurveysReader,
    preconditionProviders: processPreconditionProviders,
    clock: deps.clock,
  });
  app.use('/process-executions', processesModule.processExecutions);
  app.use('/process-executions', processesModule.executionSchedule);
  app.use('/process-executions', processesModule.executionTransitions);
  app.use('/process-executions', processesModule.executionBoard);
  app.use('/schedule-activities', processesModule.scheduleActivities);
  const sessionsModule = createSessionsModule({
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    dbProvider: deps.dbProvider,
    authenticate: authServices.authenticate,
    requirePermission: authorizationServices.requirePermission,
    permissionChecker: authorizationServices.authorizer,
    freezeChecker: createSessionEvidenceFreezeChecker(deps.dbProvider),
    emailSender,
    logoUrlResolver,
    fileStorage,
    logger: deps.logger,
    clock: deps.clock,
  });
  app.use('/sessions', sessionsModule.sessions);
  app.use('/sessions', sessionsModule.sessionEvidences);
  app.use('/evidences', sessionsModule.evidences);
  app.use('/process-executions', sessionsModule.executionSessions);
  const minutesPdfGenerator = createMinutesPdfGenerator(generateAnnexPdfUseCase);
  const minutesModule = createMinutesModule({
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    dbProvider: deps.dbProvider,
    authenticate: authServices.authenticate,
    requirePermission: authorizationServices.requirePermission,
    permissionChecker: authorizationServices.authorizer,
    fileStorage,
    pdfGenerator: minutesPdfGenerator,
    logger: deps.logger,
    clock: deps.clock,
  });
  app.use('/sessions', minutesModule.minutes);
  app.use('/minutes', minutesModule.minutesById);
  const surveysModule = createSurveysModule({
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    dbProvider: deps.dbProvider,
    authenticate: authServices.authenticate,
    requirePermission: authorizationServices.requirePermission,
    permissionChecker: authorizationServices.authorizer,
    minParticipationResolver: parameterResolver,
    invitationTtlResolver: parameterResolver,
    emailSender,
    logoUrlResolver,
    publicAppUrl,
    publicRateLimiter: createRateLimiter('public', deps.env),
    logger: deps.logger,
    clock: deps.clock,
  });
  app.use('/sessions', surveysModule.sessionSurveys);
  app.use('/survey-questions', surveysModule.surveyQuestions);
  app.use('/surveys', surveysModule.surveys);
  app.use('/invitations', surveysModule.invitations);
  app.use('/public', surveysModule.publicSurveys);
  app.use(
    '/quality-committees',
    createQualityCommitteeModule({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
      permissionChecker: authorizationServices.authorizer,
      clock: deps.clock,
    }),
  );
  const academicDependencies = {
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    dbProvider: deps.dbProvider,
    authenticate: authServices.authenticate,
    requirePermission: authorizationServices.requirePermission,
    permissionChecker: authorizationServices.authorizer,
    clock: deps.clock,
  };
  app.use('/study-plans', createAcademicModule(academicDependencies));
  const { courseOfferingsRouter, myCoursesRouter } =
    createCourseOfferingModule(academicDependencies);
  const { courseOfferingEnrollmentsRouter, enrollmentsRouter } =
    createEnrollmentModule(academicDependencies);
  app.use('/course-offerings', courseOfferingsRouter);
  app.use('/course-offerings', courseOfferingEnrollmentsRouter);
  app.use('/enrollments', enrollmentsRouter);
  app.use('/my-courses', myCoursesRouter);
  const alignmentMatrixPdfGenerator = createAlignmentMatrixPdfGenerator(generateAnnexPdfUseCase);
  app.use(
    '/alignment-matrices',
    createMeasurementModule({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
      permissionChecker: authorizationServices.authorizer,
      pdfGenerator: alignmentMatrixPdfGenerator,
    }),
  );

  const planAssessmentDefaultsReader: PlanAssessmentDefaultsReader = {
    async resolve(semesterCode) {
      try {
        const [directWeight, indirectWeight, target] = await Promise.all([
          parameterResolver.resolve('PESO_DIRECTA', semesterCode),
          parameterResolver.resolve('PESO_INDIRECTA', semesterCode),
          parameterResolver.resolve('META_AG', semesterCode),
        ]);
        return {
          directWeight,
          indirectWeight,
          target,
        };
      } catch (error) {
        if (error instanceof AppError && error.httpStatus !== 500) {
          throw error;
        }
        throw new ConflictError(
          error instanceof Error
            ? error.message
            : 'No se pudieron resolver los parámetros del Plan Assessment.',
        );
      }
    },
  };

  app.use(
    '/plan-assessments',
    createPlanAssessmentModule({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
      permissionChecker: authorizationServices.authorizer,
      defaultsReader: planAssessmentDefaultsReader,
    }),
  );

  app.use(
    '/instruments',
    createInstrumentModule({
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      dbProvider: deps.dbProvider,
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
      permissionChecker: authorizationServices.authorizer,
    }),
  );

  const measurementThresholdReader: MeasurementThresholdReader = {
    async resolve(semesterCode) {
      try {
        return await parameterResolver.resolve('UMBRAL_LOGRADO', semesterCode);
      } catch (error) {
        if (error instanceof AppError && error.httpStatus !== 500) {
          throw error;
        }
        throw new ConflictError(
          error instanceof Error
            ? error.message
            : 'No se pudo resolver el umbral de logro vigente.',
        );
      }
    },
  };

  const measurementParametersReader: MeasurementParametersReader = {
    async resolveAll(semesterCode) {
      try {
        return await parameterResolver.resolveAll(semesterCode);
      } catch (error) {
        if (error instanceof AppError && error.httpStatus !== 500) {
          throw error;
        }
        throw new ConflictError(
          error instanceof Error
            ? error.message
            : 'No se pudieron resolver los parámetros vigentes del semestre.',
        );
      }
    },
  };

  const courseMeasurementModule = createCourseMeasurementModule({
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    dbProvider: deps.dbProvider,
    authenticate: authServices.authenticate,
    requirePermission: authorizationServices.requirePermission,
    permissionChecker: authorizationServices.authorizer,
    thresholdReader: measurementThresholdReader,
    parametersReader: measurementParametersReader,
    annex11PdfGenerator: createAnnex11PdfGenerator(generateAnnexPdfUseCase),
  });

  app.use('/course-offerings', courseMeasurementModule.courseOfferingMeasurements);
  app.use('/measurements', courseMeasurementModule.measurementRecords);

  const resultsModule = createResultsModule({
    dbProvider: deps.dbProvider,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    permissionChecker: authorizationServices.authorizer,
    parametersReader: measurementParametersReader,
  });
  app.use(
    '/results/graduate-attributes',
    createResultsRouter({
      controller: new ResultsController({
        calculateAttributeResultsUseCase: resultsModule.calculateAttributeResults,
        recalculateAttributeResultsUseCase: resultsModule.recalculateAttributeResults,
        listAttributesBelowTargetUseCase: resultsModule.listAttributesBelowTarget,
        getAttributeHistoryUseCase: resultsModule.getAttributeHistory,
      }),
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
    }),
  );

  const reportesModule = createReportesModule({
    dbProvider: deps.dbProvider,
    permissionChecker: createDashboardPermissionChecker({
      authorizer: authorizationServices.authorizer,
      myPermissions: authorizationServices.getMyPermissionsUseCase,
    }),
    onboardingGrantsReader: createOnboardingGrantsReader({
      myPermissions: authorizationServices.getMyPermissionsUseCase,
    }),
  });
  app.use(
    '/me',
    createOnboardingProgressRouter({
      controller: new OnboardingProgressController({
        getOnboardingProgressUseCase: reportesModule.getOnboardingProgress,
      }),
      authenticate: authServices.authenticate,
    }),
  );
  app.use(
    '/dashboard',
    createDashboardRouter({
      controller: new DashboardController({ getDashboardUseCase: reportesModule.getDashboard }),
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
    }),
  );

  const auditoriaModule = createAuditoriaModule({
    dbProvider: deps.dbProvider,
    accessChecker: authorizationServices.authorizer,
    chainVerifier:
      deps.auditChainVerifier ?? createPrismaAuditServices(deps.dbProvider).chainVerifier,
  });
  app.use(
    '/auditoria',
    createAuditRouter({
      controller: new AuditController({
        queryAuditUseCase: auditoriaModule.queryAudit,
        searchAuditActorsUseCase: auditoriaModule.searchAuditActors,
        verifyAuditIntegrityUseCase: auditoriaModule.verifyAuditIntegrity,
      }),
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
    }),
  );

  const backupLogger = deps.logger ?? createLogger(deps.env);
  const backupsModule = createBackupsModule({
    dbProvider: deps.dbProvider,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    accessChecker: authorizationServices.authorizer,
    runner:
      deps.backupRunner ??
      new PgDumpBackupRunner({
        databaseUrl: deps.env.DATABASE_URL,
        backupDir: deps.env.BACKUP_DIR,
        pgDumpPath: deps.env.BACKUP_PG_DUMP_PATH,
        timeoutMs: deps.env.BACKUP_TIMEOUT_SECONDS * 1000,
        logger: backupLogger,
      }),
    fileStore: deps.backupFileStore ?? new FsBackupFileStore(deps.env.BACKUP_DIR),
    logger: backupLogger,
    staleAfterMs: deps.env.BACKUP_STALE_AFTER_SECONDS * 1000,
    backupDir: deps.env.BACKUP_DIR,
    pgDumpPath: deps.env.BACKUP_PG_DUMP_PATH,
    ...(deps.backupJobScheduler ? { scheduler: deps.backupJobScheduler } : {}),
    ...(deps.clock ? { clock: deps.clock } : {}),
  });
  app.use(
    '/backups',
    createBackupsRouter({
      controller: new BackupsController({
        executeManualBackupUseCase: backupsModule.executeManualBackup,
        listBackupsUseCase: backupsModule.listBackups,
        downloadBackupUseCase: backupsModule.downloadBackup,
      }),
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
    }),
  );

  app.use(
    '/improvement-actions',
    createImprovementRouter({
      controller: new ImprovementController({
        registerImprovementActionUseCase: improvementModule.registerImprovementAction,
        listImprovementActionsUseCase: improvementModule.listImprovementActions,
        advanceImprovementActionUseCase: improvementModule.advanceImprovementAction,
        registerActionFollowUpUseCase: improvementModule.registerActionFollowUp,
        registerActionReportUseCase: improvementModule.registerActionReport,
        evaluateActionImpactUseCase: improvementModule.evaluateActionImpact,
        getImprovementActionUseCase: improvementModule.getImprovementAction,
      }),
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
    }),
  );
  app.use(
    '/improvement-plans',
    createImprovementPlansRouter({
      controller: new ImprovementPlansController({
        createImprovementPlanUseCase: improvementModule.createImprovementPlan,
        submitImprovementPlanForApprovalUseCase: improvementModule.submitImprovementPlan,
        closeImprovementPlanUseCase: improvementModule.closeImprovementPlan,
        listImprovementPlansUseCase: improvementModule.listImprovementPlans,
        getImprovementPlanUseCase: improvementModule.getImprovementPlan,
        exportImprovementPlanAnnexUseCase: createExportImprovementPlanAnnexUseCase({
          dbProvider: deps.dbProvider,
          permissionChecker: authorizationServices.authorizer,
          pdfGenerator: createImprovementAnnexPdfGenerator(generateAnnexPdfUseCase),
        }),
      }),
      authenticate: authServices.authenticate,
      requirePermission: authorizationServices.requirePermission,
    }),
  );
}
