import { z } from 'zod';
import { improvementActionSchema } from './improvement-actions.js';

export const IMPROVEMENT_PLAN_YEAR_MIN = 2000;
export const IMPROVEMENT_PLAN_YEAR_MAX = 2100;
export const IMPROVEMENT_PLAN_MAX_ACTIONS = 100;
export const IMPROVEMENT_PLAN_ID_MAX_LENGTH = 64;
export const IMPROVEMENT_PLAN_PAGE_SIZE_DEFAULT = 20;
export const IMPROVEMENT_PLAN_PAGE_SIZE_MAX = 100;

export const improvementPlanStatusSchema = z.enum([
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'IN_FOLLOW_UP',
  'CLOSED',
]);
export type ImprovementPlanStatusDto = z.infer<typeof improvementPlanStatusSchema>;

const idSchema = (label: string) =>
  z
    .string({ message: `Indica ${label}` })
    .trim()
    .min(1, `Indica ${label}`)
    .max(
      IMPROVEMENT_PLAN_ID_MAX_LENGTH,
      `El identificador no puede superar ${IMPROVEMENT_PLAN_ID_MAX_LENGTH} caracteres (${label})`,
    );

export const createImprovementPlanRequestSchema = z
  .object({
    year: z
      .number({ message: 'Indica el año del plan' })
      .int('El año del plan debe ser un número entero')
      .min(IMPROVEMENT_PLAN_YEAR_MIN, `El año debe ser al menos ${IMPROVEMENT_PLAN_YEAR_MIN}`)
      .max(IMPROVEMENT_PLAN_YEAR_MAX, `El año no puede superar ${IMPROVEMENT_PLAN_YEAR_MAX}`),
    actionIds: z
      .array(idSchema('la acción de mejora'), { message: 'Indica las acciones de mejora' })
      .min(1, 'Indica al menos una acción de mejora')
      .max(
        IMPROVEMENT_PLAN_MAX_ACTIONS,
        `No puedes incluir más de ${IMPROVEMENT_PLAN_MAX_ACTIONS} acciones en un plan`,
      )
      .refine((ids) => new Set(ids).size === ids.length, {
        message: 'Las acciones de mejora no pueden repetirse',
      }),
  })
  .strict();
export type CreateImprovementPlanRequestDto = z.infer<typeof createImprovementPlanRequestSchema>;

export const submitImprovementPlanRequestSchema = z
  .object({
    resolutionId: idSchema('la resolución'),
  })
  .strict();
export type SubmitImprovementPlanRequestDto = z.infer<typeof submitImprovementPlanRequestSchema>;

export const closeImprovementPlanRequestSchema = z.preprocess(
  (value) => (value === undefined ? {} : value),
  z.object({}).strict(),
);
export type CloseImprovementPlanRequestDto = z.infer<typeof closeImprovementPlanRequestSchema>;

export const improvementPlanSchema = z
  .object({
    id: z.string(),
    programId: z.string(),
    year: z.number().int(),
    status: improvementPlanStatusSchema,
    resolutionId: z.string().nullable(),
    submittedAt: z.string().datetime().nullable(),
    approvedAt: z.string().datetime().nullable(),
    actionCount: z.number().int().min(0),
    createdAt: z.string().datetime(),
  })
  .strict();
export type ImprovementPlanDto = z.infer<typeof improvementPlanSchema>;

export const improvementPlanDetailSchema = improvementPlanSchema
  .extend({
    actions: z.array(improvementActionSchema),
    /** El plan En seguimiento con todas sus acciones Evaluadas puede cerrarse (LS 5.12, HU-067 CA3). */
    canClose: z.boolean(),
  })
  .strict();
export type ImprovementPlanDetailDto = z.infer<typeof improvementPlanDetailSchema>;

export const listImprovementPlansQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(IMPROVEMENT_PLAN_PAGE_SIZE_MAX)
      .default(IMPROVEMENT_PLAN_PAGE_SIZE_DEFAULT),
    year: z.coerce
      .number()
      .int()
      .min(IMPROVEMENT_PLAN_YEAR_MIN)
      .max(IMPROVEMENT_PLAN_YEAR_MAX)
      .optional(),
    status: improvementPlanStatusSchema.optional(),
  })
  .strict();
export type ListImprovementPlansQueryDto = z.infer<typeof listImprovementPlansQuerySchema>;

export const listImprovementPlansResponseSchema = z
  .object({
    items: z.array(improvementPlanSchema),
    total: z.number().int().min(0),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
  })
  .strict();
export type ListImprovementPlansResponseDto = z.infer<typeof listImprovementPlansResponseSchema>;
