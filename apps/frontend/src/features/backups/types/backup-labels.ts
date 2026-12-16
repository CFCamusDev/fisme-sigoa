import type { BackupFailureReasonDto, BackupTypeDto } from '@sigoa/shared';

export const BACKUP_TYPE_LABELS: Record<BackupTypeDto, string> = {
  AUTOMATIC: 'Automático',
  MANUAL: 'Manual',
};

export const BACKUP_FAILURE_LABELS: Record<BackupFailureReasonDto, string> = {
  DUMP_FAILED:
    'Falló la ejecución de pg_dump al generar el volcado. Revisa el registro técnico del servidor y la versión del cliente PostgreSQL.',
  TIMEOUT:
    'El respaldo superó el tiempo máximo permitido. Aumenta BACKUP_TIMEOUT_SECONDS si la base creció.',
  INTERRUPTED:
    'El respaldo se interrumpió antes de terminar por un reinicio del servidor. Vuelve a intentarlo.',
  TOOL_MISSING:
    'No se encontró pg_dump en el servidor. Instala el cliente de PostgreSQL en el entorno o configura BACKUP_PG_DUMP_PATH.',
  STORAGE_NOT_WRITABLE:
    'El directorio de respaldos no es escribible. Verifica los permisos de la carpeta o del volumen montado en BACKUP_DIR.',
  INSUFFICIENT_SPACE:
    'Espacio insuficiente en disco para guardar el respaldo. Libera espacio o amplía el volumen asignado a BACKUP_DIR.',
  DATABASE_UNREACHABLE:
    'No se pudo conectar a la base de datos para generar el respaldo. Verifica que PostgreSQL esté activo y accesible.',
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
