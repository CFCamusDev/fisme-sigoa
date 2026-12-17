import type { BackupFailureReason, BackupRecordProps } from '../entities/backup-record.js';

export interface CreateInProgressBackupInput {
  readonly id: string;
  readonly fileName: string;
  readonly startedAt: Date;
  readonly requestedById: string;
}

export interface AutomaticBackupEntry {
  readonly id: string;
  readonly fileName: string;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly startedAt: Date;
}

export interface BackupPageQuery {
  readonly skip: number;
  readonly take: number;
}

/**
 * Persistencia del historial de backups (RS-075). Las transiciones son condicionales (`IF
 * IN_PROGRESS`): de N ejecuciones simultáneas solo una gana y devuelve `true` (AGENTS.md §4.2.7).
 */
export interface BackupRepository {
  /** Falla con `BackupInProgressError` si ya hay otro backup en curso (índice único parcial). */
  createInProgress(input: CreateInProgressBackupInput): Promise<BackupRecordProps>;
  completeIfInProgress(input: {
    id: string;
    sizeBytes: number;
    sha256: string;
    completedAt: Date;
  }): Promise<boolean>;
  failIfInProgress(input: {
    id: string;
    reason: BackupFailureReason;
    completedAt: Date;
  }): Promise<boolean>;
  /** Pasa a `FAILED/INTERRUPTED` los registros en curso iniciados antes de `startedBefore`. */
  failStaleInProgress(startedBefore: Date, completedAt: Date): Promise<BackupRecordProps[]>;
  findById(id: string): Promise<BackupRecordProps | null>;
  findPage(query: BackupPageQuery): Promise<{ items: BackupRecordProps[]; total: number }>;
  /** De los nombres dados, devuelve los que ya tienen registro. */
  findExistingFileNames(fileNames: readonly string[]): Promise<Set<string>>;
  /** Inserta los automáticos que no existen y devuelve solo los realmente insertados. */
  insertAutomaticIfAbsent(entries: readonly AutomaticBackupEntry[]): Promise<BackupRecordProps[]>;
}
