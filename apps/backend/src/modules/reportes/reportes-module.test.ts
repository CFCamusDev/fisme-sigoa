import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import {
  createReportesModule,
  GetDashboardUseCase,
  type DashboardPermissionChecker,
} from './index.js';

describe('createReportesModule (HU-069)', () => {
  it('builds the dashboard use case with the given dependencies', () => {
    const reportes = createReportesModule({
      dbProvider: mock<DbProvider>(),
      permissionChecker: mock<DashboardPermissionChecker>(),
    });

    expect(reportes.getDashboard).toBeInstanceOf(GetDashboardUseCase);
  });
});
