import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import { createReportesModule } from './index.js';

describe('createReportesModule (HU-069)', () => {
  it('builds the module with the given dependencies', () => {
    const reportes = createReportesModule({ dbProvider: mock<DbProvider>() });

    expect(reportes.name).toBe('reportes');
  });
});
