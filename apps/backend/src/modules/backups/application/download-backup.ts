import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  BackupFileMissingError,
  BackupNotCompletedError,
  BackupNotFoundError,
} from '../domain/errors/backup-errors.js';
import type { BackupAccessChecker } from '../domain/ports/backup-access-checker.js';
import type { BackupFileStore } from '../domain/ports/backup-file-store.js';
import type { BackupRepository } from '../domain/ports/backup-repository.js';
import { toBackupDto } from './backup-dto.js';

export interface DownloadBackupCommand {
  readonly actorId: string;
  readonly backupId: string;
  readonly ip?: string | undefined;
  readonly meta?: { method?: string; route?: string };
}

export interface DownloadBackupResult {
  readonly fileName: string;
  readonly sizeBytes: number;
  /** Abre el flujo de lectura; el controlador lo transmite sin cargarlo en memoria. */
  open(): Promise<NodeJS.ReadableStream>;
}

export interface DownloadBackupDependencies {
  readonly accessChecker: BackupAccessChecker;
  readonly repository: BackupRepository;
  readonly fileStore: BackupFileStore;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

/**
 * Descarga de un backup (RF-072, CA2). Exige `backup.descargar` Global (RS-002). Solo se descarga
 * un backup completo cuyo archivo aún existe (la retención puede haberlo borrado). La descarga se
 * audita (`DOWNLOAD`) en una transacción antes de entregar el flujo (D7); el nombre del archivo sale
 * del registro, nunca del cliente.
 */
export class DownloadBackupUseCase {
  constructor(private readonly deps: DownloadBackupDependencies) {}

  async execute(command: DownloadBackupCommand): Promise<DownloadBackupResult> {
    await this.deps.accessChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'backup.descargar',
      scope: 'GLOBAL',
      ...(command.meta ? { meta: command.meta } : {}),
    });

    const record = await this.deps.repository.findById(command.backupId);
    if (!record) {
      throw new BackupNotFoundError();
    }
    if (record.status !== 'COMPLETED' || record.sizeBytes === null) {
      throw new BackupNotCompletedError();
    }
    if (!(await this.deps.fileStore.exists(record.fileName))) {
      throw new BackupFileMissingError();
    }

    const dto = toBackupDto(record, true);
    await this.deps.unitOfWork.run(async () => {
      await this.deps.auditLogger.log({
        action: 'DOWNLOAD',
        entity: 'BackupRecord',
        entityId: record.id,
        actor: command.actorId,
        ip: command.ip,
        before: null,
        after: dto,
      });
    });

    const { fileName, sizeBytes } = record;
    return {
      fileName,
      sizeBytes,
      open: async () => {
        const content = await this.deps.fileStore.open(fileName);
        if (!content) {
          throw new BackupFileMissingError();
        }
        return content.stream;
      },
    };
  }
}
