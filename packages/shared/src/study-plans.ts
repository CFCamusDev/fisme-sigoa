import { z } from 'zod';

export const STUDY_PLAN_CURRICULUM_NUMBER_MAX = 999;
export const STUDY_PLAN_VERSION_MAX = 99;
export const STUDY_PLAN_ID_MAX_LENGTH = 64;
export const STUDY_PLAN_LIST_PAGE_SIZE_DEFAULT = 10;
export const STUDY_PLAN_LIST_PAGE_SIZE_MAX = 50;

export const STUDY_PLAN_STATUSES = ['CURRENT', 'HISTORICAL'] as const;

export const studyPlanStatusSchema = z.enum(STUDY_PLAN_STATUSES, {
  message: 'El estado del plan de estudios debe ser CURRENT o HISTORICAL',
});

export type StudyPlanStatusDto = z.infer<typeof studyPlanStatusSchema>;

export const registerStudyPlanRequestSchema = z
  .object({
    curriculumNumber: z
      .number({ message: 'Indica el número de currículo' })
      .int('El número de currículo debe ser un entero')
      .min(1, 'El número de currículo debe ser mayor o igual a 1')
      .max(
        STUDY_PLAN_CURRICULUM_NUMBER_MAX,
        `El número de currículo no puede superar ${STUDY_PLAN_CURRICULUM_NUMBER_MAX}`,
      ),
    version: z
      .number({ message: 'Indica la versión del plan' })
      .int('La versión debe ser un entero')
      .min(1, 'La versión debe ser mayor o igual a 1')
      .max(STUDY_PLAN_VERSION_MAX, `La versión no puede superar ${STUDY_PLAN_VERSION_MAX}`),
    makeCurrent: z.boolean().default(true),
  })
  .strict();

export type RegisterStudyPlanRequest = z.infer<typeof registerStudyPlanRequestSchema>;
export type RegisterStudyPlanInput = z.input<typeof registerStudyPlanRequestSchema>;

export const studyPlanIdParamsSchema = z
  .object({
    id: z
      .string({ message: 'El identificador del plan de estudios es obligatorio' })
      .trim()
      .min(1, 'El identificador del plan de estudios es obligatorio')
      .max(
        STUDY_PLAN_ID_MAX_LENGTH,
        `El identificador del plan de estudios no puede superar ${STUDY_PLAN_ID_MAX_LENGTH} caracteres`,
      ),
  })
  .strict();

export type StudyPlanIdParams = z.infer<typeof studyPlanIdParamsSchema>;

export const markStudyPlanCurrentRequestSchema = z.preprocess(
  (value) => (value === undefined ? {} : value),
  z.object({}).strict(),
);

export type MarkStudyPlanCurrentRequest = z.infer<typeof markStudyPlanCurrentRequestSchema>;

export const studyPlanListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(STUDY_PLAN_LIST_PAGE_SIZE_MAX)
      .default(STUDY_PLAN_LIST_PAGE_SIZE_DEFAULT),
  })
  .strict();

export type StudyPlanListQuery = z.infer<typeof studyPlanListQuerySchema>;

export const studyPlanSchema = z
  .object({
    id: z.string().min(1),
    curriculumNumber: z.number().int().min(1),
    version: z.number().int().min(1),
    status: studyPlanStatusSchema,
    createdAt: z.string().datetime({ message: 'La fecha de creación debe estar en formato ISO' }),
    updatedAt: z
      .string()
      .datetime({ message: 'La fecha de actualización debe estar en formato ISO' }),
  })
  .strict();

export type StudyPlanDto = z.infer<typeof studyPlanSchema>;

export const studyPlanListResponseSchema = z
  .object({
    items: z.array(studyPlanSchema),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1).max(STUDY_PLAN_LIST_PAGE_SIZE_MAX),
    total: z.number().int().nonnegative(),
  })
  .strict();

export type StudyPlanListResponse = z.infer<typeof studyPlanListResponseSchema>;
