import { Router, type RequestHandler } from 'express';
import type { AuditLogger } from '../../shared/audit/audit-logger.js';
import type { FileStorage } from '../../shared/storage/file-storage.js';
import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import type { UnitOfWork } from '../../shared/unit-of-work/unit-of-work.js';
import { CorrectMinutesUseCase } from './application/correct-minutes.js';
import { DownloadMinutesPdfUseCase } from './application/download-minutes-pdf.js';
import { DownloadMinutesSignedPdfUseCase } from './application/download-minutes-signed-pdf.js';
import { EditMinutesUseCase } from './application/edit-minutes.js';
import { GenerateMinutesUseCase } from './application/generate-minutes.js';
import { CommitteeMinutesSubmitBlockersResolver } from './application/submit-blockers-resolver.js';
import { GetMinutesByIdUseCase } from './application/get-minutes-by-id.js';
import { GetSessionMinutesUseCase } from './application/get-session-minutes.js';
import { ReturnMinutesToDraftUseCase } from './application/return-minutes-to-draft.js';
import { SignMinutesUseCase } from './application/sign-minutes.js';
import { SubmitMinutesForReviewUseCase } from './application/submit-minutes-for-review.js';
import type {
  GeneratedMinutesPdf,
  GenerateMinutesPdfInput,
  MinutesPdfGenerator,
  MinutesPermissionChecker,
} from './domain/ports/index.js';
import type { MinutesRenderData } from './domain/policies/build-minutes-render-data.js';

export type {
  GeneratedMinutesPdf,
  GenerateMinutesPdfInput,
  MinutesPdfGenerator,
  MinutesRenderData,
};
export { Minutes } from './domain/entities/minutes.js';
export { MinutesNumber } from './domain/value-objects/minutes-number.js';
export { buildMinutesRenderData } from './domain/policies/build-minutes-render-data.js';
import { MinutesController } from './infrastructure/http/minutes.controller.js';
import {
  createMinutesByIdRouter,
  createMinutesRouter,
} from './infrastructure/http/minutes.routes.js';
import { PrismaMinutesCatalogReader } from './infrastructure/prisma/prisma-minutes-catalog-reader.js';
import { PrismaMinutesCommitteeReader } from './infrastructure/prisma/prisma-minutes-committee-reader.js';
import { PrismaMinutesContributionRepository } from './infrastructure/prisma/prisma-minutes-contribution-repository.js';
import { PrismaMinutesEvidenceRepository } from './infrastructure/prisma/prisma-minutes-evidence-repository.js';
import { PrismaMinutesRepository } from './infrastructure/prisma/prisma-minutes-repository.js';
import { PrismaMinutesSourceReader } from './infrastructure/prisma/prisma-minutes-source-reader.js';
import { PrismaMinutesTemplateReader } from './infrastructure/prisma/prisma-minutes-template-reader.js';
import { PrismaSessionEvidenceReader } from './infrastructure/prisma/prisma-session-evidence-reader.js';
import { FileStorageMinutesSignedFileStorage } from './infrastructure/storage/file-storage-minutes-signed-file-storage.js';

export interface MinutesModuleDependencies {
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly dbProvider: DbProvider;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (permission: string, scope?: 'GLOBAL' | 'OWN') => RequestHandler;
  readonly permissionChecker: MinutesPermissionChecker;
  readonly fileStorage: FileStorage;
  readonly pdfGenerator: MinutesPdfGenerator;
  readonly logger?: { error(obj: Record<string, unknown>, message: string): void };
  readonly clock?: () => Date;
}

export interface MinutesModuleRouters {
  /** Rutas anidadas en la sesión (`/sessions`). */
  readonly minutes: Router;
  /** Rutas por id del acta (`/minutes`). */
  readonly minutesById: Router;
}

/** Módulo de actas de sesión (HU-042, RF-042). Sin dependencias devuelve routers vacíos. */
export function createMinutesModule(deps?: MinutesModuleDependencies): MinutesModuleRouters {
  if (!deps) {
    return { minutes: Router(), minutesById: Router() };
  }

  const sourceReader = new PrismaMinutesSourceReader(deps.dbProvider);
  const templateReader = new PrismaMinutesTemplateReader(deps.dbProvider);
  const catalogReader = new PrismaMinutesCatalogReader(deps.dbProvider);
  const committeeReader = new PrismaMinutesCommitteeReader(deps.dbProvider);
  const submitBlockersResolver = new CommitteeMinutesSubmitBlockersResolver(committeeReader);
  const minutesRepository = new PrismaMinutesRepository(deps.dbProvider);
  const contributionRepository = new PrismaMinutesContributionRepository(deps.dbProvider);
  const minutesEvidenceRepository = new PrismaMinutesEvidenceRepository(deps.dbProvider);
  const sessionEvidenceReader = new PrismaSessionEvidenceReader(deps.dbProvider, deps.fileStorage);

  const generateMinutesUseCase = new GenerateMinutesUseCase({
    submitBlockersResolver,
    sourceReader,
    templateReader,
    catalogReader,
    minutesRepository,
    contributionRepository,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });
  const getSessionMinutesUseCase = new GetSessionMinutesUseCase({
    submitBlockersResolver,
    minutesRepository,
    contributionRepository,
    templateReader,
    catalogReader,
    permissionChecker: deps.permissionChecker,
  });
  const editMinutesUseCase = new EditMinutesUseCase({
    submitBlockersResolver,
    minutesRepository,
    contributionRepository,
    sourceReader,
    templateReader,
    catalogReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });
  const submitMinutesForReviewUseCase = new SubmitMinutesForReviewUseCase({
    minutesRepository,
    contributionRepository,
    sourceReader,
    templateReader,
    committeeReader,
    sessionEvidenceReader,
    minutesEvidenceRepository,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });
  const returnMinutesToDraftUseCase = new ReturnMinutesToDraftUseCase({
    submitBlockersResolver,
    minutesRepository,
    contributionRepository,
    minutesEvidenceRepository,
    sourceReader,
    templateReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });
  const signedFileStorage = new FileStorageMinutesSignedFileStorage(deps.fileStorage);
  const signMinutesUseCase = new SignMinutesUseCase({
    minutesRepository,
    contributionRepository,
    sourceReader,
    templateReader,
    fileStorage: signedFileStorage,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    logger: deps.logger,
    clock: deps.clock,
  });
  const correctMinutesUseCase = new CorrectMinutesUseCase({
    submitBlockersResolver,
    minutesRepository,
    contributionRepository,
    sourceReader,
    templateReader,
    catalogReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
    clock: deps.clock,
  });
  const getMinutesByIdUseCase = new GetMinutesByIdUseCase({
    submitBlockersResolver,
    minutesRepository,
    contributionRepository,
    templateReader,
    catalogReader,
    permissionChecker: deps.permissionChecker,
  });
  const downloadMinutesPdfUseCase = new DownloadMinutesPdfUseCase({
    minutesRepository,
    contributionRepository,
    templateReader,
    sessionEvidenceReader,
    permissionChecker: deps.permissionChecker,
    pdfGenerator: deps.pdfGenerator,
  });
  const downloadMinutesSignedPdfUseCase = new DownloadMinutesSignedPdfUseCase({
    minutesRepository,
    signedFileStorage,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });
  const controller = new MinutesController({
    generateMinutesUseCase,
    getSessionMinutesUseCase,
    editMinutesUseCase,
    submitMinutesForReviewUseCase,
    returnMinutesToDraftUseCase,
    signMinutesUseCase,
    correctMinutesUseCase,
    getMinutesByIdUseCase,
    downloadMinutesPdfUseCase,
    downloadMinutesSignedPdfUseCase,
  });
  const routerDeps = {
    controller,
    authenticate: deps.authenticate,
    requirePermission: deps.requirePermission,
  };

  return {
    minutes: createMinutesRouter(routerDeps),
    minutesById: createMinutesByIdRouter(routerDeps),
  };
}
