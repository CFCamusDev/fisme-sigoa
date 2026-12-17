import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import { GetDashboardUseCase } from './application/get-dashboard.js';
import { GetOnboardingProgressUseCase } from './application/get-onboarding-progress.js';
import type { DashboardClock } from './domain/ports/clock.js';
import type { DashboardPermissionChecker } from './domain/ports/dashboard-permission-checker.js';
import type { OnboardingGrantsReader } from './domain/ports/onboarding-grants-reader.js';
import { PrismaDashboardReader } from './infrastructure/prisma/prisma-dashboard-reader.js';
import { PrismaOnboardingProgressReader } from './infrastructure/prisma/prisma-onboarding-progress-reader.js';
import { SystemDashboardClock } from './infrastructure/system-dashboard-clock.js';

export interface ReportesModuleDependencies {
  readonly dbProvider: DbProvider;
  readonly permissionChecker: DashboardPermissionChecker;
  readonly onboardingGrantsReader: OnboardingGrantsReader;
  readonly clock?: DashboardClock;
}

export interface ReportesModule {
  readonly getDashboard: GetDashboardUseCase;
  readonly getOnboardingProgress: GetOnboardingProgressUseCase;
}

/**
 * Composición del módulo `reportes` (M13). Es un modelo de lectura: sus casos de uso no cambian
 * datos. Las rutas HTTP se montan aparte (HU-069, T-069-06).
 */
export function createReportesModule(deps: ReportesModuleDependencies): ReportesModule {
  const clock = deps.clock ?? new SystemDashboardClock();
  return {
    getDashboard: new GetDashboardUseCase({
      permissionChecker: deps.permissionChecker,
      reader: new PrismaDashboardReader(deps.dbProvider),
      clock,
    }),
    getOnboardingProgress: new GetOnboardingProgressUseCase({
      grantsReader: deps.onboardingGrantsReader,
      progressReader: new PrismaOnboardingProgressReader(deps.dbProvider),
      clock,
    }),
  };
}

export type { GetDashboardCommand, GetDashboardResult } from './application/get-dashboard.types.js';
export type { DashboardClock } from './domain/ports/clock.js';
export type { DashboardPermissionChecker } from './domain/ports/dashboard-permission-checker.js';
export type { DashboardScope } from './domain/policies/dashboard-scope.js';
export type { OnboardingGrantsReader } from './domain/ports/onboarding-grants-reader.js';
export { GetDashboardUseCase, GetOnboardingProgressUseCase };
export { OnboardingProgressController } from './infrastructure/http/onboarding-progress.controller.js';
export { createOnboardingProgressRouter } from './infrastructure/http/onboarding-progress.routes.js';
export { DashboardController } from './infrastructure/http/dashboard.controller.js';
export { createDashboardRouter } from './infrastructure/http/dashboard.routes.js';
