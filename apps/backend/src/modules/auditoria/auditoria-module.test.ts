import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import {
  createAuditoriaModule,
  QueryAuditUseCase,
  VerifyAuditIntegrityUseCase,
  type AuditAccessChecker,
  type AuditChainVerifierPort,
} from './index.js';

describe('createAuditoriaModule (HU-071)', () => {
  it('builds both use cases with the given dependencies', () => {
    const auditoria = createAuditoriaModule({
      dbProvider: mock<DbProvider>(),
      accessChecker: mock<AuditAccessChecker>(),
      chainVerifier: mock<AuditChainVerifierPort>(),
    });

    expect(auditoria.queryAudit).toBeInstanceOf(QueryAuditUseCase);
    expect(auditoria.verifyAuditIntegrity).toBeInstanceOf(VerifyAuditIntegrityUseCase);
  });
});
