import type { BackupFailureReasonDto, BackupTypeDto } from '@sigoa/shared';

export const BACKUP_TYPE_LABELS: Record<BackupTypeDto, string> = {
  AUTOMATIC: 'Automático',
  MANUAL: 'Manual',
};

export const BACKUP_FAILURE_LABELS: Record<BackupFailureReasonDto, string> = {
  DUMP_FAILED: 'Falló el volcado de la base de datos.',
  TIMEOUT: 'Superó el tiempo máximo permitido.',
  INTERRUPTED: 'Se interrumpió antes de terminar.',
  TOOL_MISSING:
    'No se encontró la herramienta de respaldo (pg_dump) en el servidor. Verifica que el cliente de PostgreSQL esté instalado o configura BACKUP_PG_DUMP_PATH.',
  STORAGE_NOT_WRITABLE:
    'No se pudo escribir en la carpeta de respaldos. Verifica los permisos o el volumen.',
  DATABASE_UNREACHABLE: 'No se pudo conectar a la base de datos para generar el respaldo.',
};

const SIZE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const;
const SIZE_FORMAT = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 });

/** Tamaño legible (1 024 en 1 024) con el formato numérico es-PE. */
export function formatFileSize(bytes: number | null): string {
  if (bytes === null) {
    return '—';
  }
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < SIZE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${SIZE_FORMAT.format(value)} ${SIZE_UNITS[unit]}`;
}
