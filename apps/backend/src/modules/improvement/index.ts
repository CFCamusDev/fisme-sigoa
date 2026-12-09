import type { AuditLogger } from '../../shared/audit/audit-logger.js';
import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import type { UnitOfWork } from '../../shared/unit-of-work/unit-of-work.js';
import { ListImprovementActionsUseCase } from './application/list-improvement-actions.js';
import { RegisterImprovementActionUseCase } from './application/register-improvement-action.js';
import type { ImprovementPermissionChecker } from './domain/ports/improvement-permission-checker.js';
import { PrismaImprovementActionRepository } from './infrastructure/prisma/prisma-improvement-action-repository.js';
import { PrismaImprovementReferenceReader } from './infrastructure/prisma/prisma-improvement-reference-reader.js';
import { PrismaImprovementSourceReader } from './infrastructure/prisma/prisma-improvement-source-reader.js';

export interface ImprovementModuleDependencies {
  readonly dbProvider: DbProvider;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly permissionChecker: ImprovementPermissionChecker;
}

export interface ImprovementModule {
  readonly registerImprovementAction: RegisterImprovementActionUseCase;
  readonly listImprovementActions: ListImprovementActionsUseCase;
}

/**
 * Composición del módulo `improvement` (M12, HU-064): construye el repositorio, los lectores de
 * origen y referencias, y los casos de uso. Las rutas HTTP se montan en `routes.ts`.
 */
export function createImprovementModule(deps: ImprovementModuleDependencies): ImprovementModule {
  const repository = new PrismaImprovementActionRepository(deps.dbProvider);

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
  };
}

export { ImprovementController } from './infrastructure/http/improvement.controller.js';
export { createImprovementRouter } from './infrastructure/http/improvement.routes.js';
export * from './domain/errors/improvement-errors.js';
