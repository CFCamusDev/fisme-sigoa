import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import { QueryAuditUseCase } from './application/query-audit.js';
import { SearchAuditActorsUseCase } from './application/search-audit-actors.js';
import {
  VerifyAuditIntegrityUseCase,
  type AuditChainVerifierPort,
} from './application/verify-audit-integrity.js';
import type { AuditAccessChecker } from './domain/ports/audit-access-checker.js';
import { PrismaAuditLabelReader } from './infrastructure/prisma/prisma-audit-label-reader.js';
import { PrismaAuditLogReader } from './infrastructure/prisma/prisma-audit-log-reader.js';

export interface AuditoriaModuleDependencies {
  readonly dbProvider: DbProvider;
  readonly accessChecker: AuditAccessChecker;
  /** Verificador de la cadena de `shared/audit` (HU-075), con su ancla y su lector. */
  readonly chainVerifier: AuditChainVerifierPort;
  readonly now?: () => Date;
}

export interface AuditoriaModule {
  readonly queryAudit: QueryAuditUseCase;
  readonly searchAuditActors: SearchAuditActorsUseCase;
  readonly verifyAuditIntegrity: VerifyAuditIntegrityUseCase;
}

/**
 * Composición del módulo `auditoria` (M13, HU-071). Es un modelo de lectura sobre `audit_logs`:
 * ningún caso de uso escribe en la bitácora. Las rutas HTTP se montan aparte (T-071-06, T-071-07).
 */
export function createAuditoriaModule(deps: AuditoriaModuleDependencies): AuditoriaModule {
  const labelReader = new PrismaAuditLabelReader(deps.dbProvider);
  return {
    queryAudit: new QueryAuditUseCase({
      accessChecker: deps.accessChecker,
      reader: new PrismaAuditLogReader(deps.dbProvider),
      labelReader,
    }),
    searchAuditActors: new SearchAuditActorsUseCase({
      accessChecker: deps.accessChecker,
      labelReader,
    }),
    verifyAuditIntegrity: new VerifyAuditIntegrityUseCase({
      accessChecker: deps.accessChecker,
      chainVerifier: deps.chainVerifier,
      ...(deps.now ? { now: deps.now } : {}),
    }),
  };
}

export type { AuditAccessChecker } from './domain/ports/audit-access-checker.js';
export type { QueryAuditCommand, QueryAuditResult } from './application/query-audit.js';
export type { SearchAuditActorsCommand } from './application/search-audit-actors.js';
export type {
  AuditChainVerifierPort,
  VerifyAuditIntegrityCommand,
  VerifyAuditIntegrityResult,
} from './application/verify-audit-integrity.js';
export { QueryAuditUseCase, SearchAuditActorsUseCase, VerifyAuditIntegrityUseCase };
export { AuditController } from './infrastructure/http/audit.controller.js';
export { createAuditRouter } from './infrastructure/http/audit.routes.js';
