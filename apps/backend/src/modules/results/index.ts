import type { AuditLogger } from '../../shared/audit/audit-logger.js';
import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import type { UnitOfWork } from '../../shared/unit-of-work/unit-of-work.js';
import { AttributeResultsCalculator } from './application/attribute-results-calculator.js';
import { CalculateAttributeResultsUseCase } from './application/calculate-attribute-results.js';
import { GetAttributeHistoryUseCase } from './application/get-attribute-history.js';
import { ListAttributesBelowTargetUseCase } from './application/list-attributes-below-target.js';
import { RecalculateAttributeResultsUseCase } from './application/recalculate-attribute-results.js';
import type { ResultsParametersReader } from './domain/ports/results-parameters-reader.js';
import type { ResultsPermissionChecker } from './domain/ports/results-permission-checker.js';
import { PrismaAttributeGoalReader } from './infrastructure/prisma/prisma-attribute-goal-reader.js';
import { PrismaAttributeResultRepository } from './infrastructure/prisma/prisma-attribute-result-repository.js';
import { PrismaDirectAchievementReader } from './infrastructure/prisma/prisma-direct-achievement-reader.js';
import { PrismaIndirectAchievementReader } from './infrastructure/prisma/prisma-indirect-achievement-reader.js';
import { PrismaResultsAttributeReader } from './infrastructure/prisma/prisma-results-attribute-reader.js';
import { PrismaResultsSemesterReader } from './infrastructure/prisma/prisma-results-semester-reader.js';

export interface ResultsModuleDependencies {
  readonly dbProvider: DbProvider;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly permissionChecker: ResultsPermissionChecker;
  readonly parametersReader: ResultsParametersReader;
}

export interface ResultsModule {
  readonly calculateAttributeResults: CalculateAttributeResultsUseCase;
  readonly recalculateAttributeResults: RecalculateAttributeResultsUseCase;
  readonly listAttributesBelowTarget: ListAttributesBelowTargetUseCase;
  readonly getAttributeHistory: GetAttributeHistoryUseCase;
}

/**
 * Composición del módulo `results` (M11): construye repositorios, lectores de fuentes y los casos
 * de uso. Las rutas HTTP se montan aparte (HU-061, tramo 2).
 */
export function createResultsModule(deps: ResultsModuleDependencies): ResultsModule {
  const repository = new PrismaAttributeResultRepository(deps.dbProvider);
  const semesterReader = new PrismaResultsSemesterReader(deps.dbProvider);
  const calculator = new AttributeResultsCalculator({
    directReader: new PrismaDirectAchievementReader(deps.dbProvider),
    indirectReader: new PrismaIndirectAchievementReader(deps.dbProvider),
    goalReader: new PrismaAttributeGoalReader(deps.dbProvider),
    parametersReader: deps.parametersReader,
  });
  const common = {
    permissionChecker: deps.permissionChecker,
    semesterReader,
    repository,
    calculator,
    unitOfWork: deps.unitOfWork,
    auditLogger: deps.auditLogger,
  };

  return {
    calculateAttributeResults: new CalculateAttributeResultsUseCase(common),
    recalculateAttributeResults: new RecalculateAttributeResultsUseCase(common),
    listAttributesBelowTarget: new ListAttributesBelowTargetUseCase({
      permissionChecker: deps.permissionChecker,
      semesterReader,
      repository,
    }),
    getAttributeHistory: new GetAttributeHistoryUseCase({
      permissionChecker: deps.permissionChecker,
      attributeReader: new PrismaResultsAttributeReader(deps.dbProvider),
      repository,
    }),
  };
}

export type {
  AttributeResultDto,
  AttributeResultsDto,
} from './application/attribute-results-dto.js';
export type {
  AttributeBelowTargetDto,
  AttributesBelowTargetDto,
} from './application/attributes-below-target-dto.js';
export type { CalculateAttributeResultsCommand } from './application/calculate-attribute-results.types.js';
export type {
  AttributeHistoryDto,
  AttributeHistoryPointDto,
  GetAttributeHistoryCommand,
} from './application/get-attribute-history.types.js';
export type { ListAttributesBelowTargetCommand } from './application/list-attributes-below-target.types.js';
export type { RecalculateAttributeResultsCommand } from './application/recalculate-attribute-results.types.js';
export type { ResultsParametersReader } from './domain/ports/results-parameters-reader.js';
export type {
  ResultsPermission,
  ResultsPermissionChecker,
} from './domain/ports/results-permission-checker.js';
export {
  CalculateAttributeResultsUseCase,
  GetAttributeHistoryUseCase,
  ListAttributesBelowTargetUseCase,
  RecalculateAttributeResultsUseCase,
};
export { ResultsController } from './infrastructure/http/results.controller.js';
export { createResultsRouter } from './infrastructure/http/results.routes.js';
