import type { AuditLogger } from '../../shared/audit/audit-logger.js';
import type { DbProvider } from '../../shared/prisma/prisma-unit-of-work.js';
import type { UnitOfWork } from '../../shared/unit-of-work/unit-of-work.js';
import { DownloadBackupUseCase } from './application/download-backup.js';
import { ExecuteManualBackupUseCase } from './application/execute-manual-backup.js';
import { ListBackupsUseCase } from './application/list-backups.js';
import type { BackupAccessChecker } from './domain/ports/backup-access-checker.js';
import type { BackupFileStore } from './domain/ports/backup-file-store.js';
import type { BackupJobScheduler } from './domain/ports/backup-job-scheduler.js';
import type { BackupLogger } from './domain/ports/backup-logger.js';
import type { BackupRunner } from './domain/ports/backup-runner.js';
import { verifyBackupEnvironment } from './infrastructure/backup-startup-check.js';
import { InProcessBackupJobScheduler } from './infrastructure/in-process-backup-job-scheduler.js';
import { PrismaBackupRepository } from './infrastructure/prisma/prisma-backup-repository.js';

/** Un backup en curso más viejo que esto se da por interrumpido (30 minutos). */
export const DEFAULT_BACKUP_STALE_AFTER_MS = 30 * 60 * 1000;

export interface BackupsModuleDependencies {
  readonly dbProvider: DbProvider;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly accessChecker: BackupAccessChecker;
  readonly runner: BackupRunner;
  readonly fileStore: BackupFileStore;
  readonly logger: BackupLogger;
  readonly scheduler?: BackupJobScheduler;
  readonly staleAfterMs?: number;
  readonly clock?: () => Date;
  readonly backupDir?: string;
  readonly pgDumpPath?: string;
}

export interface BackupsModule {
  readonly executeManualBackup: ExecuteManualBackupUseCase;
  readonly listBackups: ListBackupsUseCase;
  readonly downloadBackup: DownloadBackupUseCase;
}

/**
 * Composición del módulo `backups` (M13, HU-072, RS-075). Las rutas HTTP y los adaptadores de
 * volcado y de archivos se montan aparte (tramo 2).
 */
export function createBackupsModule(deps: BackupsModuleDependencies): BackupsModule {
  if (deps.backupDir && deps.pgDumpPath) {
    void verifyBackupEnvironment({
      backupDir: deps.backupDir,
      pgDumpPath: deps.pgDumpPath,
      logger: deps.logger,
    });
  }

  const repository = new PrismaBackupRepository(deps.dbProvider);
  return {
    executeManualBackup: new ExecuteManualBackupUseCase({
      accessChecker: deps.accessChecker,
      repository,
      runner: deps.runner,
      scheduler: deps.scheduler ?? new InProcessBackupJobScheduler(),
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      logger: deps.logger,
      staleAfterMs: deps.staleAfterMs ?? DEFAULT_BACKUP_STALE_AFTER_MS,
      ...(deps.clock ? { clock: deps.clock } : {}),
    }),
    listBackups: new ListBackupsUseCase({
      accessChecker: deps.accessChecker,
      repository,
      fileStore: deps.fileStore,
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
      logger: deps.logger,
    }),
    downloadBackup: new DownloadBackupUseCase({
      accessChecker: deps.accessChecker,
      repository,
      fileStore: deps.fileStore,
      unitOfWork: deps.unitOfWork,
      auditLogger: deps.auditLogger,
    }),
  };
}

export type { BackupAccessChecker } from './domain/ports/backup-access-checker.js';
export type { BackupFileStore } from './domain/ports/backup-file-store.js';
export type { BackupJobScheduler } from './domain/ports/backup-job-scheduler.js';
export type { BackupLogger } from './domain/ports/backup-logger.js';
export type { BackupRunner } from './domain/ports/backup-runner.js';
export type {
  ExecuteManualBackupCommand,
  ExecuteManualBackupResult,
} from './application/execute-manual-backup.js';
export type { DownloadBackupCommand, DownloadBackupResult } from './application/download-backup.js';
export type { ListBackupsCommand, ListBackupsResult } from './application/list-backups.js';
export {
  DownloadBackupUseCase,
  ExecuteManualBackupUseCase,
  InProcessBackupJobScheduler,
  ListBackupsUseCase,
};
export { FsBackupFileStore } from './infrastructure/fs-backup-file-store.js';
export { PgDumpBackupRunner } from './infrastructure/pg-dump-backup-runner.js';
export { BackupsController } from './infrastructure/http/backups.controller.js';
export { createBackupsRouter } from './infrastructure/http/backups.routes.js';
