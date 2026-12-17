import { z } from 'zod';
import { isValidSemesterDate } from './semester.js';

/** Acciones registrables en la auditoría (espejo de `AUDIT_ACTIONS` del backend, RS-043). */
export const AUDIT_ACTION_VALUES = [
  'CREATE',
  'UPDATE',
  'STATE_CHANGE',
  'VOID',
  'LOGIN_SUCCESS',
  'LOGIN_FAILURE',
  'ROLE_CHANGE',
  'PERMISSION_CHANGE',
  'PARAMETER_CHANGE',
  'DOWNLOAD',
  'PUBLIC_RESPONSE',
  'ACCESS_DENIED',
] as const;
export const auditActionSchema = z.enum(AUDIT_ACTION_VALUES);
export type AuditActionDto = z.infer<typeof auditActionSchema>;

/** Razones por las que la verificación de la cadena falla (RS-042, RNF-015). */
export const AUDIT_FAILURE_REASON_VALUES = [
  'SEQUENCE_GAP',
  'PREVIOUS_HASH_MISMATCH',
  'HASH_MISMATCH',
  'HEAD_MISMATCH',
] as const;
export const auditFailureReasonSchema = z.enum(AUDIT_FAILURE_REASON_VALUES);
export type AuditFailureReasonDto = z.infer<typeof auditFailureReasonSchema>;

export const AUDIT_PAGE_SIZE_MAX = 100;
export const AUDIT_PAGE_SIZE_DEFAULT = 20;
export const AUDIT_ACTOR_MAX_LENGTH = 128;
export const AUDIT_ENTITY_MAX_LENGTH = 100;

/** Secuencia como cadena de dígitos: `BigInt` no es serializable en JSON. */
export const auditSequenceSchema = z
  .string()
  .regex(/^[1-9]\d{0,17}$/, 'La secuencia debe ser un entero positivo');

const auditDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha debe tener el formato AAAA-MM-DD')
  .refine(isValidSemesterDate, 'La fecha no existe');

const optionalText = (max: number) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().trim().min(1).max(max).optional(),
  );

/** Consulta `GET /auditoria` (RF-071): filtros por usuario, entidad, acción y fecha. */
export const auditLogQuerySchema = z
  .object({
    actor: optionalText(AUDIT_ACTOR_MAX_LENGTH),
    entity: optionalText(AUDIT_ENTITY_MAX_LENGTH),
    action: auditActionSchema.optional(),
    from: auditDateSchema.optional(),
    to: auditDateSchema.optional(),
    sequence: auditSequenceSchema.optional(),
    page: z.coerce.number().int().min(1).max(1_000_000).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(AUDIT_PAGE_SIZE_MAX)
      .default(AUDIT_PAGE_SIZE_DEFAULT),
  })
  .strict();
export type AuditLogQueryDto = z.infer<typeof auditLogQuerySchema>;

const jsonValueSchema: z.ZodType<unknown> = z.unknown();

/** Registro de auditoría. Los nulos coinciden con las columnas opcionales de `audit_logs`. */
export const auditLogItemSchema = z
  .object({
    id: z.string().min(1).max(64),
    sequence: auditSequenceSchema,
    occurredAt: z.string().datetime(),
    actor: z
      .string()
      .min(1)
      .max(AUDIT_ACTOR_MAX_LENGTH + 64),
    actorName: z.string().nullable(),
    ip: z.string().max(64).nullable(),
    requestId: z.string().max(128).nullable(),
    action: auditActionSchema,
    entity: z
      .string()
      .min(1)
      .max(AUDIT_ENTITY_MAX_LENGTH + 64),
    entityId: z.string().min(1).max(128),
    entityLabel: z.string().nullable(),
    before: jsonValueSchema.nullable(),
    after: jsonValueSchema.nullable(),
    previousHash: z.string().max(128).nullable(),
    hash: z.string().min(1).max(128),
  })
  .strict();
export type AuditLogItemDto = z.infer<typeof auditLogItemSchema>;

export const auditLogPageSchema = z
  .object({
    items: z.array(auditLogItemSchema).max(AUDIT_PAGE_SIZE_MAX),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(AUDIT_PAGE_SIZE_MAX),
    total: z.number().int().min(0),
  })
  .strict();
export type AuditLogPageDto = z.infer<typeof auditLogPageSchema>;

/** Cuerpo de `POST /auditoria/verificar`: vacío (o ausente); cualquier campo se rechaza. */
export const auditVerifyBodySchema = z.preprocess(
  (value) => (value === undefined ? {} : value),
  z.object({}).strict(),
);
export type AuditVerifyBodyDto = z.infer<typeof auditVerifyBodySchema>;

export const auditVerificationSchema = z
  .object({
    valid: z.boolean(),
    checked: z.number().int().min(0),
    verifiedAt: z.string().datetime(),
    firstInvalid: z
      .object({ sequence: auditSequenceSchema, reason: auditFailureReasonSchema })
      .strict()
      .nullable(),
  })
  .strict()
  .refine((value) => value.valid === (value.firstInvalid === null), {
    message: 'firstInvalid debe existir si y solo si la cadena no es válida',
  });
export type AuditVerificationDto = z.infer<typeof auditVerificationSchema>;

export const AUDIT_ACTORS_LIMIT_DEFAULT = 20;
export const AUDIT_ACTORS_LIMIT_MAX = 50;
export const AUDIT_ACTORS_SEARCH_MAX_LENGTH = 80;

export const auditActorsQuerySchema = z
  .object({
    search: z
      .string()
      .trim()
      .max(
        AUDIT_ACTORS_SEARCH_MAX_LENGTH,
        `La búsqueda no puede superar ${AUDIT_ACTORS_SEARCH_MAX_LENGTH} caracteres`,
      )
      .optional(),
    limit: z.coerce
      .number()
      .int('El límite debe ser un entero')
      .min(1, 'El límite debe ser al menos 1')
      .max(AUDIT_ACTORS_LIMIT_MAX, `El límite máximo es ${AUDIT_ACTORS_LIMIT_MAX}`)
      .default(AUDIT_ACTORS_LIMIT_DEFAULT),
  })
  .strict();
export type AuditActorsQueryDto = z.infer<typeof auditActorsQuerySchema>;

export const auditActorOptionSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
  })
  .strict();
export type AuditActorOptionDto = z.infer<typeof auditActorOptionSchema>;

export const auditActorsResponseSchema = z
  .object({
    items: z.array(auditActorOptionSchema).max(AUDIT_ACTORS_LIMIT_MAX),
  })
  .strict();
export type AuditActorsResponseDto = z.infer<typeof auditActorsResponseSchema>;
