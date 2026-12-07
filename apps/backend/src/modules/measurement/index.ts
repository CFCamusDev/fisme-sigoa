import { Router, type RequestHandler } from 'express';
import type { AuditLogger } from '../../shared/audit/audit-logger.js';
import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import type { UnitOfWork } from '../../shared/unit-of-work/unit-of-work.js';
import { GetAlignmentMatrixUseCase } from './application/get-alignment-matrix.js';
import { MarkAlignmentCellsUseCase } from './application/mark-alignment-cells.js';
import { OpenAlignmentMatrixUseCase } from './application/open-alignment-matrix.js';
import { UpdateAlignmentMarkScaleUseCase } from './application/update-alignment-mark-scale.js';
import type { AlignmentPermissionChecker } from './domain/ports/alignment-permission-checker.js';
import { AlignmentMatrixController } from './infrastructure/http/alignment-matrix.controller.js';
import {
  createAlignmentMatrixRouter,
  type MeasurementRoutePermissionScope,
} from './infrastructure/http/alignment-matrix.routes.js';
import { PrismaAlignmentMarkRepository } from './infrastructure/prisma/prisma-alignment-mark-repository.js';
import { PrismaAlignmentMatrixRepository } from './infrastructure/prisma/prisma-alignment-matrix-repository.js';
import { PrismaAlignmentSourceReader } from './infrastructure/prisma/prisma-alignment-source-reader.js';

export interface MeasurementModuleDependencies {
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly dbProvider: DbProvider;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: MeasurementRoutePermissionScope,
  ) => RequestHandler;
  readonly permissionChecker: AlignmentPermissionChecker;
}

export function createMeasurementModule(deps?: MeasurementModuleDependencies): Router {
  if (!deps) {
    return Router();
  }

  const matrixRepository = new PrismaAlignmentMatrixRepository(deps.dbProvider);
  const markRepository = new PrismaAlignmentMarkRepository(deps.dbProvider);
  const sourceReader = new PrismaAlignmentSourceReader(deps.dbProvider);

  const getAlignmentMatrixUseCase = new GetAlignmentMatrixUseCase({
    matrixRepository,
    markRepository,
    sourceReader,
    permissionChecker: deps.permissionChecker,
  });

  const markAlignmentCellsUseCase = new MarkAlignmentCellsUseCase({
    matrixRepository,
    markRepository,
    sourceReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const openAlignmentMatrixUseCase = new OpenAlignmentMatrixUseCase({
    matrixRepository,
    markRepository,
    sourceReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const updateAlignmentMarkScaleUseCase = new UpdateAlignmentMarkScaleUseCase({
    matrixRepository,
    markRepository,
    sourceReader,
    permissionChecker: deps.permissionChecker,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  });

  const controller = new AlignmentMatrixController({
    getAlignmentMatrixUseCase,
    markAlignmentCellsUseCase,
    openAlignmentMatrixUseCase,
    updateAlignmentMarkScaleUseCase,
  });

  return createAlignmentMatrixRouter({
    controller,
    authenticate: deps.authenticate,
    requirePermission: deps.requirePermission,
  });
}

export * from './domain/errors/index.js';
export * from './domain/ports/index.js';
export * from './domain/value-objects/alignment-mark-scale.js';
