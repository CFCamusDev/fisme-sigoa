import { InvalidBackupFileNameError } from '../errors/backup-errors.js';

/**
 * Nombre de archivo de backup: solo letras, dígitos, punto, guion y guion bajo, sin separadores de
 * ruta, sin empezar por punto y terminado en `.sql.gz`. El nombre nunca lo aporta el cliente.
 */
const BACKUP_FILE_NAME_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,198}\.sql\.gz$/;
const BACKUP_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

export function isValidBackupFileName(fileName: string): boolean {
  return BACKUP_FILE_NAME_PATTERN.test(fileName) && !fileName.includes('..');
}

export function assertValidBackupFileName(fileName: string): void {
  if (!isValidBackupFileName(fileName)) {
    throw new InvalidBackupFileNameError();
  }
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

/** `sigoa-manual-aaaammdd-hhmmss-<id>.sql.gz`, con la hora en UTC (D8). */
export function buildManualBackupFileName(startedAt: Date, id: string): string {
  if (!BACKUP_ID_PATTERN.test(id)) {
    throw new InvalidBackupFileNameError();
  }
  const date = `${pad(startedAt.getUTCFullYear(), 4)}${pad(startedAt.getUTCMonth() + 1)}${pad(startedAt.getUTCDate())}`;
  const time = `${pad(startedAt.getUTCHours())}${pad(startedAt.getUTCMinutes())}${pad(startedAt.getUTCSeconds())}`;
  const fileName = `sigoa-manual-${date}-${time}-${id}.sql.gz`;
  assertValidBackupFileName(fileName);
  return fileName;
}
