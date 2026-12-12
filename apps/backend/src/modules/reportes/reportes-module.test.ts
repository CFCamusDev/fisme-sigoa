import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import {
  createReportesModule,
  GetDashboardUseCase,
  GetOnboardingProgressUseCase,
  type DashboardPermissionChecker,
  type OnboardingGrantsReader,
} from './index.js';

describe('createReportesModule (HU-069, HU-095)', () => {
  it('builds the read use cases with the given dependencies', () => {
    const reportes = createReportesModule({
      dbProvider: mock<DbProvider>(),
      permissionChecker: mock<DashboardPermissionChecker>(),
      onboardingGrantsReader: mock<OnboardingGrantsReader>(),
    });

    expect(reportes.getDashboard).toBeInstanceOf(GetDashboardUseCase);
    expect(reportes.getOnboardingProgress).toBeInstanceOf(GetOnboardingProgressUseCase);
  });
});
