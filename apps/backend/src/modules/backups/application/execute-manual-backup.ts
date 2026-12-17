import { randomUUID } from 'node:crypto';
import type { BackupDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { BackupFailureReason, BackupRecordProps } from '../domain/entities/backup-record.js';
import { BackupRunFailedError } from '../domain/errors/backup-errors.js';
import { buildManualBackupFileName } from '../domain/policies/backup-file-name.js';
import type { BackupAccessChecker } from '../domain/ports/backup-access-checker.js';
import type { BackupJobScheduler } from '../domain/ports/backup-job-scheduler.js';
import type { BackupLogger } from '../domain/ports/backup-logger.js';
import type { BackupRepository } from '../domain/ports/backup-repository.js';
import type { BackupRunner } from '../domain/ports/backup-runner.js';
import { toBackupDto } from './backup-dto.js';

export interface ExecuteManualBackupCommand {
  readonly actorId: string;
  readonly ip?: string | undefined;
  readonly meta?: { method?: string; route?: string };
}

export type ExecuteManualBackupResult = BackupDto;

export interface ExecuteManualBackupDependencies {
  readonly accessChecker: BackupAccessChecker;
  readonly repository: BackupRepository;
  readonly runner: BackupRunner;
  readonly scheduler: BackupJobScheduler;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly logger: BackupLogger;
  /** Un backup en curso más viejo que esto se considera interrumpido (D5). */
  readonly staleAfterMs: number;
  readonly idGenerator?: () => string;
  readonly clock?: () => Date;
}

const SYSTEM_ACTOR = 'system';

/**
 * Backup manual (RF-072, CA1). Exige `backup.ejecutar` Global (RS-002). En una transacción cierra
 * como interrumpidos los registros en curso vencidos, crea el registro `IN_PROGRESS` (el índice
 * único parcial de la base permite uno solo, D4) y audita; el volcado corre después en segundo
 * plano y finaliza con una actualización condicional más su auditoría en la misma transacción
 * (RS-020). Si el volcado falla se guarda un motivo cerrado; el detalle va al registro técnico.
 */
export class ExecuteManualBackupUseCase {
  private readonly idGenerator: () => string;

  private readonly clock: () => Date;

  constructor(private readonly deps: ExecuteManualBackupDependencies) {
    this.idGenerator = deps.idGenerator ?? randomUUID;
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: ExecuteManualBackupCommand): Promise<ExecuteManualBackupResult> {
    // Fuera de la transacción: el rechazo se audita (ACCESS_DENIED) y no debe revertirse.
    await this.deps.accessChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'backup.ejecutar',
      scope: 'GLOBAL',
      ...(command.meta ? { meta: command.meta } : {}),
    });

    const { record, dto } = await this.deps.unitOfWork.run(async () => {
      const now = this.clock();
      const stale = await this.deps.repository.failStaleInProgress(
        new Date(now.getTime() - this.deps.staleAfterMs),
        now,
      );
      for (const interrupted of stale) {
        await this.deps.auditLogger.log({
          action: 'STATE_CHANGE',
          entity: 'BackupRecord',
          entityId: interrupted.id,
          actor: SYSTEM_ACTOR,
          before: toBackupDto(
            { ...interrupted, status: 'IN_PROGRESS', failureReason: null, completedAt: null },
            false,
          ),
          after: toBackupDto(interrupted, false),
        });
      }

      const id = this.idGenerator();
      const created = await this.deps.repository.createInProgress({
        id,
        fileName: buildManualBackupFileName(now, id),
        startedAt: now,
        requestedById: command.actorId,
      });
      const createdDto = toBackupDto(created, false);
      await this.deps.auditLogger.log({
        action: 'CREATE',
        entity: 'BackupRecord',
        entityId: created.id,
        actor: command.actorId,
        ip: command.ip,
        before: null,
        after: createdDto,
      });
      return { record: created, dto: createdDto };
    });

    this.deps.scheduler.schedule(() => this.finish(record, command));
    return dto;
  }

  /** Corre el volcado y cierra el registro. Nunca lanza: registra el error técnico y termina. */
  private async finish(
    record: BackupRecordProps,
    command: ExecuteManualBackupCommand,
  ): Promise<void> {
    try {
      let outcome:
        | { ok: true; sizeBytes: number; sha256: string }
        | { ok: false; reason: BackupFailureReason };
      try {
        const result = await this.deps.runner.run({ fileName: record.fileName });
        outcome = { ok: true, sizeBytes: result.sizeBytes, sha256: result.sha256 };
      } catch (error) {
        this.deps.logger.error({ err: error, backupId: record.id }, 'Backup run failed');
        outcome = {
          ok: false,
          reason: error instanceof BackupRunFailedError ? error.reason : 'DUMP_FAILED',
        };
      }

      await this.deps.unitOfWork.run(async () => {
        const completedAt = this.clock();
        const before = toBackupDto(record, false);
        let after: BackupRecordProps;
        let applied: boolean;
        if (outcome.ok) {
          after = {
            ...record,
            status: 'COMPLETED',
            sizeBytes: outcome.sizeBytes,
            sha256: outcome.sha256,
            completedAt,
          };
          applied = await this.deps.repository.completeIfInProgress({
            id: record.id,
            sizeBytes: outcome.sizeBytes,
            sha256: outcome.sha256,
            completedAt,
          });
        } else {
          after = { ...record, status: 'FAILED', failureReason: outcome.reason, completedAt };
          applied = await this.deps.repository.failIfInProgress({
            id: record.id,
            reason: outcome.reason,
            completedAt,
          });
        }
        // Idempotente: si otro ya lo cerró (p. ej. como interrumpido) no se audita dos veces.
        if (!applied) {
          return;
        }
        await this.deps.auditLogger.log({
          action: 'STATE_CHANGE',
          entity: 'BackupRecord',
          entityId: record.id,
          actor: command.actorId,
          ip: command.ip,
          before,
          after: toBackupDto(after, outcome.ok),
        });
      });
    } catch (error) {
      this.deps.logger.error({ err: error, backupId: record.id }, 'Backup could not be finalized');
    }
  }
}
