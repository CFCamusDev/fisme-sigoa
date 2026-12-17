import { backupSchema, type BackupDto } from '@sigoa/shared';
import type { BackupRecordProps } from '../domain/entities/backup-record.js';

/**
 * Convierte el registro al DTO y lo valida antes de confirmar la transacción: un fallo de
 * serialización no puede ocurrir después del commit.
 */
export function toBackupDto(record: BackupRecordProps, fileAvailable: boolean): BackupDto {
  return backupSchema.parse({
    id: record.id,
    type: record.type,
    status: record.status,
    fileName: record.fileName,
    sizeBytes: record.sizeBytes,
    sha256: record.sha256,
    startedAt: record.startedAt.toISOString(),
    completedAt: record.completedAt ? record.completedAt.toISOString() : null,
    requestedByName: record.requestedByName,
    failureReason: record.failureReason,
    fileAvailable,
  });
}
