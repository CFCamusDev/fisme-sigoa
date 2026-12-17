export const BACKUP_TYPES = ['AUTOMATIC', 'MANUAL'] as const;
export type BackupType = (typeof BACKUP_TYPES)[number];

export const BACKUP_STATUSES = ['IN_PROGRESS', 'COMPLETED', 'FAILED'] as const;
export type BackupStatus = (typeof BACKUP_STATUSES)[number];

/** Motivo cerrado de un fallo: el detalle técnico va al registro de la aplicación, nunca al cliente. */
export const BACKUP_FAILURE_REASONS = [
  'DUMP_FAILED',
  'TIMEOUT',
  'INTERRUPTED',
  'TOOL_MISSING',
  'STORAGE_NOT_WRITABLE',
  'INSUFFICIENT_SPACE',
  'DATABASE_UNREACHABLE',
] as const;
export type BackupFailureReason = (typeof BACKUP_FAILURE_REASONS)[number];

/**
 * Registro de un backup de la base de datos (RF-072, RS-075). `sizeBytes`, `sha256` y
 * `completedAt` son nulos mientras el backup está en curso o si falló.
 */
export interface BackupRecordProps {
  readonly id: string;
  readonly type: BackupType;
  readonly status: BackupStatus;
  readonly fileName: string;
  readonly sizeBytes: number | null;
  readonly sha256: string | null;
  readonly startedAt: Date;
  readonly completedAt: Date | null;
  readonly requestedById: string | null;
  /** Nombres y apellidos de quien lo pidió; nunca correo ni DNI. Nulo en los automáticos. */
  readonly requestedByName: string | null;
  readonly failureReason: BackupFailureReason | null;
}
