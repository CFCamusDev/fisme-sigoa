import { z } from 'zod';

/** Espejo de los enums de `BackupRecord` del backend (RF-072, RS-075). */
export const BACKUP_TYPE_VALUES = ['AUTOMATIC', 'MANUAL'] as const;
export const backupTypeSchema = z.enum(BACKUP_TYPE_VALUES);
export type BackupTypeDto = z.infer<typeof backupTypeSchema>;

export const BACKUP_STATUS_VALUES = ['IN_PROGRESS', 'COMPLETED', 'FAILED'] as const;
export const backupStatusSchema = z.enum(BACKUP_STATUS_VALUES);
export type BackupStatusDto = z.infer<typeof backupStatusSchema>;

export const BACKUP_FAILURE_REASON_VALUES = [
  'DUMP_FAILED',
  'TIMEOUT',
  'INTERRUPTED',
  'TOOL_MISSING',
  'STORAGE_NOT_WRITABLE',
  'INSUFFICIENT_SPACE',
  'DATABASE_UNREACHABLE',
] as const;
export const backupFailureReasonSchema = z.enum(BACKUP_FAILURE_REASON_VALUES);
export type BackupFailureReasonDto = z.infer<typeof backupFailureReasonSchema>;

export const BACKUP_PAGE_SIZE_MAX = 50;
export const BACKUP_PAGE_SIZE_DEFAULT = 20;
export const BACKUP_ID_MAX_LENGTH = 40;
export const BACKUP_FILE_NAME_MAX_LENGTH = 200;

/**
 * Backup del historial. Los nulos coinciden con las columnas opcionales de `backup_records`: un
 * backup en curso o fallido no tiene tamaño ni huella, y uno automático no tiene solicitante.
 * `requestedByName` solo lleva nombres y apellidos (nunca correo ni DNI, Ley N.º 29733).
 */
export const backupSchema = z
  .object({
    id: z.string().min(1).max(BACKUP_ID_MAX_LENGTH),
    type: backupTypeSchema,
    status: backupStatusSchema,
    fileName: z.string().min(1).max(BACKUP_FILE_NAME_MAX_LENGTH),
    sizeBytes: z.number().int().min(0).nullable(),
    sha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .nullable(),
    startedAt: z.string().datetime(),
    completedAt: z.string().datetime().nullable(),
    requestedByName: z.string().min(1).max(300).nullable(),
    failureReason: backupFailureReasonSchema.nullable(),
    /** `false` si el archivo ya no existe en disco (p. ej. retención de los automáticos). */
    fileAvailable: z.boolean(),
  })
  .strict();
export type BackupDto = z.infer<typeof backupSchema>;

/** Consulta `GET /backups`: paginación acotada y campos desconocidos rechazados. */
export const backupListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(BACKUP_PAGE_SIZE_MAX)
      .default(BACKUP_PAGE_SIZE_DEFAULT),
  })
  .strict();
export type BackupListQueryDto = z.infer<typeof backupListQuerySchema>;

export const backupPageSchema = z
  .object({
    items: z.array(backupSchema).max(BACKUP_PAGE_SIZE_MAX),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(BACKUP_PAGE_SIZE_MAX),
    total: z.number().int().min(0),
  })
  .strict();
export type BackupPageDto = z.infer<typeof backupPageSchema>;

/** Cuerpo de `POST /backups`: vacío (o ausente); cualquier campo se rechaza. */
export const executeBackupBodySchema = z.preprocess(
  (value) => (value === undefined ? {} : value),
  z.object({}).strict(),
);
export type ExecuteBackupBodyDto = z.infer<typeof executeBackupBodySchema>;

/** Parámetro `:id` de `GET /backups/:id/descarga`. */
export const backupIdParamSchema = z
  .object({ id: z.string().min(1).max(BACKUP_ID_MAX_LENGTH) })
  .strict();
export type BackupIdParamDto = z.infer<typeof backupIdParamSchema>;
