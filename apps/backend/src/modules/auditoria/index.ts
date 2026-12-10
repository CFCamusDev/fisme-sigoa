import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import { QueryAuditUseCase } from './application/query-audit.js';
import type { AuditAccessChecker } from './domain/ports/audit-access-checker.js';
import { PrismaAuditLogReader } from './infrastructure/prisma/prisma-audit-log-reader.js';

export interface AuditoriaModuleDependencies {
  readonly dbProvider: DbProvider;
  readonly accessChecker: AuditAccessChecker;
}

export interface AuditoriaModule {
  readonly queryAudit: QueryAuditUseCase;
}

/**
 * Composición del módulo `auditoria` (M13, HU-071). Es un modelo de lectura sobre `audit_logs`:
 * ningún caso de uso escribe en la bitácora. Las rutas HTTP se montan aparte (T-071-06, T-071-07).
 */
export function createAuditoriaModule(deps: AuditoriaModuleDependencies): AuditoriaModule {
  return {
    queryAudit: new QueryAuditUseCase({
      accessChecker: deps.accessChecker,
      reader: new PrismaAuditLogReader(deps.dbProvider),
    }),
  };
}

export type { AuditAccessChecker } from './domain/ports/audit-access-checker.js';
export type { QueryAuditCommand, QueryAuditResult } from './application/query-audit.js';
export { QueryAuditUseCase };
