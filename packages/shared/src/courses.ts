import { z } from 'zod';

export const COURSE_CYCLE_MAX = 12;
export const COURSE_CREDITS_MAX = 30;
export const COURSE_CODE_MAX = 20;
export const COURSE_NAME_MAX = 200;
export const COURSE_STUDY_PLAN_ID_MAX_LENGTH = 64;
export const COURSE_LIST_PAGE_SIZE_DEFAULT = 20;
export const COURSE_LIST_PAGE_SIZE_MAX = 100;
export const COURSE_IMPORT_MAX_FILE_BYTES = 2_097_152;
export const COURSE_IMPORT_MAX_ROWS = 500;
export const COURSE_IMPORT_XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export const COURSE_CODE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

export const registerCourseRequestSchema = z
  .object({
    cycle: z
      .number({ message: 'Indica el ciclo del curso' })
      .int('El ciclo debe ser un número entero')
      .min(1, 'El ciclo debe ser mayor o igual a 1')
      .max(COURSE_CYCLE_MAX, `El ciclo no puede superar ${COURSE_CYCLE_MAX}`),
    code: z
      .string({ message: 'Indica el código del curso' })
      .trim()
      .min(1, 'El código del curso es obligatorio')
      .max(COURSE_CODE_MAX, `El código no puede superar ${COURSE_CODE_MAX} caracteres`)
      .regex(
        COURSE_CODE_PATTERN,
        'El código debe iniciar con letra o número y solo contener letras, números o guiones',
      ),
    name: z
      .string({ message: 'Indica el nombre del curso' })
      .trim()
      .min(1, 'El nombre del curso es obligatorio')
      .max(COURSE_NAME_MAX, `El nombre no puede superar ${COURSE_NAME_MAX} caracteres`),
    credits: z
      .number({ message: 'Indica los créditos del curso' })
      .int('Los créditos deben ser un número entero')
      .min(1, 'Los créditos deben ser mayores o igual a 1')
      .max(COURSE_CREDITS_MAX, `Los créditos no pueden superar ${COURSE_CREDITS_MAX}`),
  })
  .strict();

export type RegisterCourseRequest = z.infer<typeof registerCourseRequestSchema>;

export const courseStudyPlanParamsSchema = z
  .object({
    id: z
      .string({ message: 'El identificador del plan de estudios es obligatorio' })
      .trim()
      .min(1, 'El identificador del plan de estudios es obligatorio')
      .max(
        COURSE_STUDY_PLAN_ID_MAX_LENGTH,
        `El identificador del plan de estudios no puede superar ${COURSE_STUDY_PLAN_ID_MAX_LENGTH} caracteres`,
      ),
  })
  .strict();

export type CourseStudyPlanParams = z.infer<typeof courseStudyPlanParamsSchema>;

export const courseListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(COURSE_LIST_PAGE_SIZE_MAX)
      .default(COURSE_LIST_PAGE_SIZE_DEFAULT),
  })
  .strict();

export type CourseListQuery = z.infer<typeof courseListQuerySchema>;

export const COURSE_IMPORT_MODES = ['preview', 'confirm'] as const;

export const courseImportModeSchema = z.enum(COURSE_IMPORT_MODES, {
  message: 'El modo de importación debe ser preview o confirm',
});

export type CourseImportMode = z.infer<typeof courseImportModeSchema>;

export const courseImportQuerySchema = z
  .object({
    mode: courseImportModeSchema,
  })
  .strict();

export type CourseImportQuery = z.infer<typeof courseImportQuerySchema>;

export const courseSchema = z
  .object({
    id: z.string().min(1),
    cycle: z.number().int().min(1).max(COURSE_CYCLE_MAX),
    code: z.string().min(1).max(COURSE_CODE_MAX),
    name: z.string().min(1).max(COURSE_NAME_MAX),
    credits: z.number().int().min(1).max(COURSE_CREDITS_MAX),
    createdAt: z.string().datetime({ message: 'La fecha de creación debe estar en formato ISO' }),
  })
  .strict();

export type CourseDto = z.infer<typeof courseSchema>;

export const courseListResponseSchema = z
  .object({
    items: z.array(courseSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(COURSE_LIST_PAGE_SIZE_MAX),
    total: z.number().int().nonnegative(),
  })
  .strict();

export type CourseListResponse = z.infer<typeof courseListResponseSchema>;

export const COURSE_IMPORT_ROW_STATUSES = ['VALID', 'INVALID'] as const;

export const courseImportRowStatusSchema = z.enum(COURSE_IMPORT_ROW_STATUSES);

export type CourseImportRowStatus = z.infer<typeof courseImportRowStatusSchema>;

export const courseImportRowSchema = z
  .object({
    rowNumber: z.number().int().min(2),
    status: courseImportRowStatusSchema,
    cycle: z.number().int().nullable(),
    code: z.string().nullable(),
    name: z.string().nullable(),
    credits: z.number().int().nullable(),
    errors: z.array(z.string()),
  })
  .strict();

export type CourseImportRowDto = z.infer<typeof courseImportRowSchema>;

const nonNegativeInt = z.number().int().min(0);

export const importCoursesResponseSchema = z
  .object({
    mode: courseImportModeSchema,
    rows: z.array(courseImportRowSchema).max(COURSE_IMPORT_MAX_ROWS),
    validCount: nonNegativeInt,
    invalidCount: nonNegativeInt,
    importedCount: nonNegativeInt,
  })
  .strict();

export type ImportCoursesResponse = z.infer<typeof importCoursesResponseSchema>;
