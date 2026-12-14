import type { AuditLogger } from '../../shared/audit/audit-logger.js';
import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import type { UnitOfWork } from '../../shared/unit-of-work/unit-of-work.js';
import { ExportImprovementPlanAnnexUseCase } from './application/export-improvement-plan-annex.js';
import { EvaluateActionImpactUseCase } from './application/evaluate-action-impact.js';
import { RegisterActionReportUseCase } from './application/register-action-report.js';
import { AdvanceImprovementActionUseCase } from './application/advance-improvement-action.js';
import { ApproveImprovementPlanUseCase } from './application/approve-improvement-plan.js';
import { CloseImprovementPlanUseCase } from './application/close-improvement-plan.js';
import { CreateImprovementPlanUseCase } from './application/create-improvement-plan.js';
import { GetImprovementPlanUseCase } from './application/get-improvement-plan.js';
import { GetImprovementActionUseCase } from './application/get-improvement-action.js';
import { ListImprovementActionsUseCase } from './application/list-improvement-actions.js';
import { ListImprovementPlansUseCase } from './application/list-improvement-plans.js';
import { RegisterActionFollowUpUseCase } from './application/register-action-follow-up.js';
import { RegisterImprovementActionUseCase } from './application/register-improvement-action.js';
import { SubmitImprovementPlanForApprovalUseCase } from './application/submit-improvement-plan.js';
import type { ImprovementPermissionChecker } from './domain/ports/improvement-permission-checker.js';
import {
  createImprovementResolutionApprovedSubscriber,
  type ImprovementResolutionApprovedEvent,
} from './infrastructure/events/improvement-resolution-approved-subscriber.js';
import { PrismaActionImpactEvaluationRepository } from './infrastructure/prisma/prisma-action-impact-evaluation-repository.js';
import { PrismaActionReportRepository } from './infrastructure/prisma/prisma-action-report-repository.js';
import { PrismaActionFollowUpRepository } from './infrastructure/prisma/prisma-action-follow-up-repository.js';
import { PrismaImprovementAnnexReader } from './infrastructure/prisma/prisma-improvement-annex-reader.js';
import type { ImprovementAnnexPdfGenerator } from './domain/ports/improvement-annex-pdf-generator.js';
import { PrismaImprovementActionLabelReader } from './infrastructure/prisma/prisma-improvement-action-label-reader.js';
import { PrismaImprovementActionRepository } from './infrastructure/prisma/prisma-improvement-action-repository.js';
import { PrismaImprovementPlanRepository } from './infrastructure/prisma/prisma-improvement-plan-repository.js';
import { PrismaImprovementReferenceReader } from './infrastructure/prisma/prisma-improvement-reference-reader.js';
import { PrismaImprovementResolutionReader } from './infrastructure/prisma/prisma-improvement-resolution-reader.js';
import { PrismaImprovementSourceReader } from './infrastructure/prisma/prisma-improvement-source-reader.js';

export interface ImprovementModuleDependencies {
  readonly dbProvider: DbProvider;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly permissionChecker: ImprovementPermissionChecker;
  readonly clock?: (() => Date) | undefined;
}

export interface ImprovementModule {
  readonly registerImprovementAction: RegisterImprovementActionUseCase;
  readonly listImprovementActions: ListImprovementActionsUseCase;
  readonly advanceImprovementAction: AdvanceImprovementActionUseCase;
  readonly getImprovementAction: GetImprovementActionUseCase;
  readonly registerActionFollowUp: RegisterActionFollowUpUseCase;
  readonly registerActionReport: RegisterActionReportUseCase;
  readonly evaluateActionImpact: EvaluateActionImpactUseCase;
  readonly createImprovementPlan: CreateImprovementPlanUseCase;
  readonly submitImprovementPlan: SubmitImprovementPlanForApprovalUseCase;
  readonly closeImprovementPlan: CloseImprovementPlanUseCase;
  readonly listImprovementPlans: ListImprovementPlansUseCase;
  readonly getImprovementPlan: GetImprovementPlanUseCase;
  readonly resolutionApprovedSubscriber: (
    event: ImprovementResolutionApprovedEvent,
  ) => Promise<void>;
}

/**
 * Composición del módulo `improvement` (M12, HU-064/HU-065): construye los repositorios, los
 * lectores de origen y referencias, los casos de uso y el suscriptor de aprobación.
 */
export function createImprovementModule(deps: ImprovementModuleDependencies): ImprovementModule {
  const repository = new PrismaImprovementActionRepository(deps.dbProvider);
  const planRepository = new PrismaImprovementPlanRepository(deps.dbProvider);
  const followUpRepository = new PrismaActionFollowUpRepository(deps.dbProvider);
  const reportRepository = new PrismaActionReportRepository(deps.dbProvider);
  const evaluationRepository = new PrismaActionImpactEvaluationRepository(deps.dbProvider);
  const resolutionReader = new PrismaImprovementResolutionReader(deps.dbProvider);
  const approveImprovementPlan = new ApproveImprovementPlanUseCase({
    repository: planRepository,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    ...(deps.clock ? { clock: deps.clock } : {}),
  });

  return {
    registerImprovementAction: new RegisterImprovementActionUseCase({
      permissionChecker: deps.permissionChecker,
      sourceReader: new PrismaImprovementSourceReader(deps.dbProvider),
      referenceReader: new PrismaImprovementReferenceReader(deps.dbProvider),
      repository,
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
    }),
    listImprovementActions: new ListImprovementActionsUseCase({
      permissionChecker: deps.permissionChecker,
      repository,
    }),
    advanceImprovementAction: new AdvanceImprovementActionUseCase({
      permissionChecker: deps.permissionChecker,
      repository,
      planRepository,
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      ...(deps.clock ? { clock: deps.clock } : {}),
    }),
    getImprovementAction: new GetImprovementActionUseCase({
      permissionChecker: deps.permissionChecker,
      repository,
      followUpRepository,
      reportRepository,
      evaluationRepository,
      labelReader: new PrismaImprovementActionLabelReader(deps.dbProvider),
    }),
    registerActionFollowUp: new RegisterActionFollowUpUseCase({
      permissionChecker: deps.permissionChecker,
      repository,
      followUpRepository,
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      ...(deps.clock ? { clock: deps.clock } : {}),
    }),
    registerActionReport: new RegisterActionReportUseCase({
      permissionChecker: deps.permissionChecker,
      repository,
      reportRepository,
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      ...(deps.clock ? { clock: deps.clock } : {}),
    }),
    evaluateActionImpact: new EvaluateActionImpactUseCase({
      permissionChecker: deps.permissionChecker,
      repository,
      evaluationRepository,
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      ...(deps.clock ? { clock: deps.clock } : {}),
    }),
    createImprovementPlan: new CreateImprovementPlanUseCase({
      permissionChecker: deps.permissionChecker,
      repository: planRepository,
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      ...(deps.clock ? { clock: deps.clock } : {}),
    }),
    submitImprovementPlan: new SubmitImprovementPlanForApprovalUseCase({
      permissionChecker: deps.permissionChecker,
      repository: planRepository,
      resolutionReader,
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      ...(deps.clock ? { clock: deps.clock } : {}),
    }),
    closeImprovementPlan: new CloseImprovementPlanUseCase({
      permissionChecker: deps.permissionChecker,
      repository: planRepository,
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      ...(deps.clock ? { clock: deps.clock } : {}),
    }),
    listImprovementPlans: new ListImprovementPlansUseCase({
      permissionChecker: deps.permissionChecker,
      repository: planRepository,
    }),
    getImprovementPlan: new GetImprovementPlanUseCase({
      permissionChecker: deps.permissionChecker,
      repository: planRepository,
    }),
    resolutionApprovedSubscriber:
      createImprovementResolutionApprovedSubscriber(approveImprovementPlan),
  };
}

export interface ExportImprovementPlanAnnexDependencies {
  readonly dbProvider: DbProvider;
  readonly permissionChecker: ImprovementPermissionChecker;
  readonly pdfGenerator: ImprovementAnnexPdfGenerator;
}

/**
 * Caso de uso del Anexo 4 (HU-068). Se compone aparte porque el generador de PDF se crea después
 * del módulo en `routes.ts`.
 */
export function createExportImprovementPlanAnnexUseCase(
  deps: ExportImprovementPlanAnnexDependencies,
): ExportImprovementPlanAnnexUseCase {
  return new ExportImprovementPlanAnnexUseCase({
    permissionChecker: deps.permissionChecker,
    annexReader: new PrismaImprovementAnnexReader(deps.dbProvider),
    pdfGenerator: deps.pdfGenerator,
  });
}

export type { ExportImprovementPlanAnnexUseCase };
export type { ImprovementAnnexPdfGenerator } from './domain/ports/improvement-annex-pdf-generator.js';
export { ImprovementController } from './infrastructure/http/improvement.controller.js';
export { createImprovementRouter } from './infrastructure/http/improvement.routes.js';
export { ImprovementPlansController } from './infrastructure/http/improvement-plans.controller.js';
export { createImprovementPlansRouter } from './infrastructure/http/improvement-plans.routes.js';
export * from './domain/errors/improvement-errors.js';
export { PrismaImprovementActionOwnershipResolver } from './infrastructure/prisma/prisma-improvement-action-ownership-resolver.js';
