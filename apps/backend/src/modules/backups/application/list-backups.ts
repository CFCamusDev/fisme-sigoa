import { randomUUID } from 'node:crypto';
import { backupPageSchema, type BackupPageDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { isValidBackupFileName } from '../domain/policies/backup-file-name.js';
import type { BackupAccessChecker } from '../domain/ports/backup-access-checker.js';
import type { BackupFileStore } from '../domain/ports/backup-file-store.js';
import type { BackupLogger } from '../domain/ports/backup-logger.js';
import type { AutomaticBackupEntry, BackupRepository } from '../domain/ports/backup-repository.js';
import { toBackupDto } from './backup-dto.js';

export interface ListBackupsCommand {
  readonly actorId: string;
  readonly page: number;
  readonly pageSize: number;
  readonly meta?: { method?: string; route?: string };
}

export type ListBackupsResult = BackupPageDto;

export interface ListBackupsDependencies {
  readonly accessChecker: BackupAccessChecker;
  readonly repository: BackupRepository;
  readonly fileStore: BackupFileStore;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly logger: BackupLogger;
  readonly idGenerator?: () => string;
}

/** Tope de automáticos nuevos que se registran por consulta (los más recientes primero). */
const MAX_AUTOMATIC_PER_SYNC = 100;
const SYSTEM_ACTOR = 'system';

/**
 * Historial de backups (RF-072, CA1). Exige `backup.descargar` Global (RS-002) (D3). Antes de leer
 * la página registra los backups automáticos de `postgres-backup-local` que aún no tienen registro
 * (INC-1, RS-075): la inserción es idempotente por nombre de archivo y solo audita lo realmente
 * insertado, de modo que consultas simultáneas no duplican. Un fallo al leer el volumen no impide
 * mostrar el historial.
 */
export class ListBackupsUseCase {
  private readonly idGenerator: () => string;

  constructor(private readonly deps: ListBackupsDependencies) {
    this.idGenerator = deps.idGenerator ?? randomUUID;
  }

  async execute(command: ListBackupsCommand): Promise<ListBackupsResult> {
    await this.deps.accessChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'backup.descargar',
      scope: 'GLOBAL',
      ...(command.meta ? { meta: command.meta } : {}),
    });

    await this.syncAutomaticBackups();

    const { items, total } = await this.deps.repository.findPage({
      skip: (command.page - 1) * command.pageSize,
      take: command.pageSize,
    });
    const dtos = await Promise.all(
      items.map(async (record) =>
        toBackupDto(
          record,
          record.status === 'COMPLETED' && (await this.deps.fileStore.exists(record.fileName)),
        ),
      ),
    );

    return backupPageSchema.parse({
      items: dtos,
      page: command.page,
      pageSize: command.pageSize,
      total,
    });
  }

  private async syncAutomaticBackups(): Promise<void> {
    try {
      const files = (await this.deps.fileStore.listAutomatic())
        .filter((file) => isValidBackupFileName(file.fileName))
        .sort((a, b) => b.modifiedAt.getTime() - a.modifiedAt.getTime())
        .slice(0, MAX_AUTOMATIC_PER_SYNC);
      if (files.length === 0) {
        return;
      }
      const existing = await this.deps.repository.findExistingFileNames(
        files.map((file) => file.fileName),
      );
      const missing = files.filter((file) => !existing.has(file.fileName));
      if (missing.length === 0) {
        return;
      }

      // La huella se calcula por flujo asíncrono, fuera de la transacción y solo para lo nuevo.
      const entries: AutomaticBackupEntry[] = [];
      for (const file of missing) {
        entries.push({
          id: this.idGenerator(),
          fileName: file.fileName,
          sizeBytes: file.sizeBytes,
          sha256: await this.deps.fileStore.computeSha256(file.fileName),
          startedAt: file.modifiedAt,
        });
      }

      await this.deps.unitOfWork.run(async () => {
        const inserted = await this.deps.repository.insertAutomaticIfAbsent(entries);
        for (const record of inserted) {
          await this.deps.auditLogger.log({
            action: 'CREATE',
            entity: 'BackupRecord',
            entityId: record.id,
            actor: SYSTEM_ACTOR,
            before: null,
            after: toBackupDto(record, true),
          });
        }
      });
    } catch (error) {
      this.deps.logger.error({ err: error }, 'Automatic backups could not be registered');
    }
  }
}
