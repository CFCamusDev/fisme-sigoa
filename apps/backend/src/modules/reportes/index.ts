import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import { GetDashboardUseCase } from './application/get-dashboard.js';
import type { DashboardClock } from './domain/ports/clock.js';
import type { DashboardPermissionChecker } from './domain/ports/dashboard-permission-checker.js';
import { PrismaDashboardReader } from './infrastructure/prisma/prisma-dashboard-reader.js';
import { SystemDashboardClock } from './infrastructure/system-dashboard-clock.js';

export interface ReportesModuleDependencies {
  readonly dbProvider: DbProvider;
  readonly permissionChecker: DashboardPermissionChecker;
  readonly clock?: DashboardClock;
}

export interface ReportesModule {
  readonly getDashboard: GetDashboardUseCase;
}

/**
 * Composición del módulo `reportes` (M13). Es un modelo de lectura: sus casos de uso no cambian
 * datos. Las rutas HTTP se montan aparte (HU-069, T-069-06).
 */
export function createReportesModule(deps: ReportesModuleDependencies): ReportesModule {
  return {
    getDashboard: new GetDashboardUseCase({
      permissionChecker: deps.permissionChecker,
      reader: new PrismaDashboardReader(deps.dbProvider),
      clock: deps.clock ?? new SystemDashboardClock(),
    }),
  };
}

export type { GetDashboardCommand, GetDashboardResult } from './application/get-dashboard.types.js';
export type { DashboardClock } from './domain/ports/clock.js';
export type { DashboardPermissionChecker } from './domain/ports/dashboard-permission-checker.js';
export type { DashboardScope } from './domain/policies/dashboard-scope.js';
export { GetDashboardUseCase };
export { DashboardController } from './infrastructure/http/dashboard.controller.js';
export { createDashboardRouter } from './infrastructure/http/dashboard.routes.js';
