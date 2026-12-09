import { z } from 'zod';
import { courseOfferingSchema } from './course-offerings.js';

export const STUDENT_CODE_MAX = 20;
export const STUDENT_FULL_NAME_MAX = 200;
export const STUDENT_EMAIL_MAX = 254;
export const STUDENT_DNI_LENGTH = 8;
export const ENROLLMENT_ID_MAX_LENGTH = 64;
export const ENROLLMENT_IMPORT_MAX_FILE_BYTES = 2_097_152;
export const ENROLLMENT_IMPORT_MAX_ROWS = 500;
export const ENROLLMENT_LIST_PAGE_SIZE_DEFAULT = 20;
export const ENROLLMENT_LIST_PAGE_SIZE_MAX = 100;
export const ENROLLMENT_IMPORT_XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const STUDENT_CODE_PATTERN = /^[A-Za-z0-9-]+$/;
export const STUDENT_DNI_PATTERN = /^\d{8}$/;

export const ENROLLMENT_STATUSES = ['ACTIVE', 'DISABLED'] as const;

export const enrollmentStatusSchema = z.enum(ENROLLMENT_STATUSES, {
  message: 'El estado de matrícula debe ser ACTIVE o DISABLED',
});

export type EnrollmentStatusDto = z.infer<typeof enrollmentStatusSchema>;

export const SUGGESTED_NOT_EVALUATED_REASONS = ['DISABLED'] as const;

export const suggestedNotEvaluatedReasonSchema = z.enum(SUGGESTED_NOT_EVALUATED_REASONS, {
  message: 'El motivo sugerido debe ser DISABLED',
});

export type SuggestedNotEvaluatedReasonDto = z.infer<typeof suggestedNotEvaluatedReasonSchema>;

export const changeEnrollmentStatusRequestSchema = z
  .object({
    status: enrollmentStatusSchema,
  })
  .strict();

export type ChangeEnrollmentStatusRequest = z.infer<typeof changeEnrollmentStatusRequestSchema>;

export const enrollmentParamsSchema = z
  .object({
    id: z
      .string({ message: 'El identificador de la matrícula es obligatorio' })
      .trim()
      .min(1, 'El identificador de la matrícula es obligatorio')
      .max(
        ENROLLMENT_ID_MAX_LENGTH,
        `El identificador de la matrícula no puede superar ${ENROLLMENT_ID_MAX_LENGTH} caracteres`,
      ),
  })
  .strict();

export type EnrollmentParams = z.infer<typeof enrollmentParamsSchema>;

export const enrollmentOfferingParamsSchema = z
  .object({
    id: z
      .string({ message: 'El identificador del curso del semestre es obligatorio' })
      .trim()
      .min(1, 'El identificador del curso del semestre es obligatorio')
      .max(
        ENROLLMENT_ID_MAX_LENGTH,
        `El identificador del curso del semestre no puede superar ${ENROLLMENT_ID_MAX_LENGTH} caracteres`,
      ),
  })
  .strict();

export type EnrollmentOfferingParams = z.infer<typeof enrollmentOfferingParamsSchema>;

export const ENROLLMENT_IMPORT_MODES = ['preview', 'confirm'] as const;

export const enrollmentImportModeSchema = z.enum(ENROLLMENT_IMPORT_MODES, {
  message: 'El modo de importación debe ser preview o confirm',
});

export type EnrollmentImportMode = z.infer<typeof enrollmentImportModeSchema>;

export const enrollmentImportQuerySchema = z
  .object({
    mode: enrollmentImportModeSchema,
  })
  .strict();

export type EnrollmentImportQuery = z.infer<typeof enrollmentImportQuerySchema>;

export const enrollmentStudentSummarySchema = z
  .object({
    id: z.string().min(1),
    code: z.string().min(1).max(STUDENT_CODE_MAX),
    fullName: z.string().min(1).max(STUDENT_FULL_NAME_MAX),
  })
  .strict();

export type EnrollmentStudentSummaryDto = z.infer<typeof enrollmentStudentSummarySchema>;

export const enrollmentSchema = z
  .object({
    id: z.string().min(1),
    courseOfferingId: z.string().min(1),
    student: enrollmentStudentSummarySchema,
    status: enrollmentStatusSchema,
    suggestedNotEvaluatedReason: suggestedNotEvaluatedReasonSchema.nullable(),
    updatedAt: z
      .string()
      .datetime({ message: 'La fecha de actualización debe estar en formato ISO' }),
  })
  .strict();

export type EnrollmentDto = z.infer<typeof enrollmentSchema>;

export const ENROLLMENT_IMPORT_ROW_STATUSES = ['VALID', 'INVALID'] as const;

export const enrollmentImportRowStatusSchema = z.enum(ENROLLMENT_IMPORT_ROW_STATUSES, {
  message: 'El estado de la fila debe ser VALID o INVALID',
});

export const ENROLLMENT_STUDENT_ORIGINS = ['NEW', 'REUSED'] as const;

export const enrollmentStudentOriginSchema = z.enum(ENROLLMENT_STUDENT_ORIGINS, {
  message: 'El origen del estudiante debe ser NEW o REUSED',
});

export const enrollmentImportRowSchema = z
  .object({
    rowNumber: z.number().int().min(2),
    code: z.string().nullable(),
    fullName: z.string().nullable(),
    status: enrollmentImportRowStatusSchema,
    studentOrigin: enrollmentStudentOriginSchema.nullable(),
    errors: z.array(z.string()),
  })
  .strict();

export type EnrollmentImportRowDto = z.infer<typeof enrollmentImportRowSchema>;

export const importEnrollmentResponseSchema = z
  .object({
    mode: enrollmentImportModeSchema,
    rows: z.array(enrollmentImportRowSchema),
    validCount: z.number().int().min(0),
    invalidCount: z.number().int().min(0),
    importedCount: z.number().int().min(0),
    createdStudentsCount: z.number().int().min(0),
    reusedStudentsCount: z.number().int().min(0),
  })
  .strict();

export type ImportEnrollmentResponseDto = z.infer<typeof importEnrollmentResponseSchema>;

export const registerEnrollmentRequestSchema = z
  .object({
    code: z
      .string({ message: 'Indica el código del estudiante' })
      .trim()
      .min(1, 'El código del estudiante es obligatorio')
      .max(STUDENT_CODE_MAX, `El código no puede superar ${STUDENT_CODE_MAX} caracteres`)
      .regex(STUDENT_CODE_PATTERN, 'El código solo puede contener letras, números o guiones'),
    fullName: z
      .string({ message: 'Indica los apellidos y nombres del estudiante' })
      .trim()
      .min(1, 'Los apellidos y nombres son obligatorios')
      .max(
        STUDENT_FULL_NAME_MAX,
        `Los apellidos y nombres no pueden superar ${STUDENT_FULL_NAME_MAX} caracteres`,
      ),
    dni: z
      .string()
      .trim()
      .regex(STUDENT_DNI_PATTERN, 'El DNI debe tener exactamente 8 dígitos numéricos')
      .nullable()
      .optional(),
    email: z
      .string()
      .trim()
      .max(STUDENT_EMAIL_MAX, `El correo no puede superar ${STUDENT_EMAIL_MAX} caracteres`)
      .email('El correo electrónico no tiene un formato válido')
      .nullable()
      .optional(),
  })
  .strict();

export type RegisterEnrollmentRequest = z.infer<typeof registerEnrollmentRequestSchema>;

export const enrollmentListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1, 'La página debe ser mayor o igual a 1').default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1, 'El tamaño de página debe ser mayor o igual a 1')
      .max(
        ENROLLMENT_LIST_PAGE_SIZE_MAX,
        `El tamaño de página no puede superar ${ENROLLMENT_LIST_PAGE_SIZE_MAX}`,
      )
      .default(ENROLLMENT_LIST_PAGE_SIZE_DEFAULT),
  })
  .strict();

export type EnrollmentListQuery = z.infer<typeof enrollmentListQuerySchema>;

export const enrollmentListResponseSchema = z
  .object({
    offering: courseOfferingSchema,
    items: z.array(enrollmentSchema),
    total: z.number().int().min(0),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
  })
  .strict();

export type EnrollmentListResponseDto = z.infer<typeof enrollmentListResponseSchema>;
