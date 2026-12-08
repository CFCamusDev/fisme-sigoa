import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../shared/audit/in-memory-audit-logger.js';
import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import {
  CalculateAttributeResultsUseCase,
  createResultsModule,
  GetAttributeHistoryUseCase,
  RecalculateAttributeResultsUseCase,
  type ResultsParametersReader,
  type ResultsPermissionChecker,
} from './index.js';

describe('createResultsModule (HU-061, INC-2)', () => {
  it('builds both use cases with the given dependencies', () => {
    const results = createResultsModule({
      dbProvider: mock<DbProvider>(),
      unitOfWork: { run: (work) => work() },
      auditLogger: new InMemoryAuditLogger(),
      permissionChecker: mock<ResultsPermissionChecker>(),
      parametersReader: mock<ResultsParametersReader>(),
    });

    expect(results.calculateAttributeResults).toBeInstanceOf(CalculateAttributeResultsUseCase);
    expect(results.recalculateAttributeResults).toBeInstanceOf(RecalculateAttributeResultsUseCase);
    expect(results.getAttributeHistory).toBeInstanceOf(GetAttributeHistoryUseCase);
  });
});
