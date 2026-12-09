import { z } from 'zod';

export const PLAN_ASSESSMENT_ID_MAX_LENGTH = 64;
export const PLAN_ASSESSMENT_TEXT_MAX_LENGTH = 500;
export const PLAN_ASSESSMENT_MAX_ITEMS_PER_ATTRIBUTE = 2;
export const PLAN_ASSESSMENT_MAX_DIRECT_COURSES = 20;

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 32 || code === 127) {
      return true;
    }
  }
  return false;
}

function idSchema(label: string) {
  return z
    .string({ message: `El identificador ${label} es obligatorio` })
    .trim()
    .min(1, `El identificador ${label} es obligatorio`)
    .max(
      PLAN_ASSESSMENT_ID_MAX_LENGTH,
      `El identificador ${label} no puede superar ${PLAN_ASSESSMENT_ID_MAX_LENGTH} caracteres`,
    );
}

function requiredTextSchema(label: string) {
  return z
    .string({ message: `El campo ${label} es obligatorio` })
    .trim()
    .min(1, `El campo ${label} es obligatorio`)
    .max(
      PLAN_ASSESSMENT_TEXT_MAX_LENGTH,
      `El campo ${label} no puede superar ${PLAN_ASSESSMENT_TEXT_MAX_LENGTH} caracteres`,
    )
    .refine((value) => !hasControlCharacters(value), {
      message: `El campo ${label} no puede contener caracteres de control`,
    });
}

function optionalPercentSchema(label: string) {
  return z
    .number({ message: `El campo ${label} debe ser un número entero` })
    .int(`El campo ${label} debe ser un número entero`)
    .min(0, `El campo ${label} debe estar entre 0 y 100`)
    .max(100, `El campo ${label} debe estar entre 0 y 100`)
    .nullable()
    .optional();
}

export const measurementTypeSchema = z.enum(['DIRECT', 'INDIRECT']);
export type MeasurementTypeDto = z.infer<typeof measurementTypeSchema>;

export const planAssessmentStatusSchema = z.enum(['DRAFT', 'APPROVED', 'CLOSED']);
export type PlanAssessmentStatusDto = z.infer<typeof planAssessmentStatusSchema>;

export const planAssessmentParamsSchema = z
  .object({
    id: idSchema('del Plan Assessment'),
  })
  .strict();

export type PlanAssessmentParams = z.infer<typeof planAssessmentParamsSchema>;

export const getPlanAssessmentQuerySchema = z
  .object({
    executionId: idSchema('de la ejecución'),
  })
  .strict();

export type GetPlanAssessmentQueryDto = z.infer<typeof getPlanAssessmentQuerySchema>;

export const openPlanAssessmentRequestSchema = z
  .object({
    executionId: idSchema('de la ejecución'),
  })
  .strict();

export type OpenPlanAssessmentRequest = z.infer<typeof openPlanAssessmentRequestSchema>;

const courseIdsSchema = z
  .array(idSchema('del curso'), { message: 'La lista de cursos debe ser un arreglo' })
  .max(
    PLAN_ASSESSMENT_MAX_DIRECT_COURSES,
    `No puedes seleccionar más de ${PLAN_ASSESSMENT_MAX_DIRECT_COURSES} cursos`,
  )
  .superRefine((courseIds, ctx) => {
    const seen = new Set<string>();
    courseIds.forEach((courseId, index) => {
      if (seen.has(courseId)) {
        ctx.addIssue({
          code: 'custom',
          path: [index],
          message: `El curso «${courseId}» está repetido`,
        });
      }
      seen.add(courseId);
    });
  });

export const planAssessmentItemInputSchema = z
  .object({
    measurementType: measurementTypeSchema,
    focus: requiredTextSchema('enfoque'),
    weight: optionalPercentSchema('peso'),
    method: requiredTextSchema('método'),
    courseIds: courseIdsSchema,
    evidence: requiredTextSchema('evidencia'),
    responsible: requiredTextSchema('responsable'),
    frequency: requiredTextSchema('frecuencia'),
    target: optionalPercentSchema('meta'),
  })
  .strict();

export type PlanAssessmentItemInputDto = z.infer<typeof planAssessmentItemInputSchema>;

export const savePlanAssessmentItemsRequestSchema = z
  .object({
    attributeId: idSchema('del atributo del graduado'),
    items: z
      .array(planAssessmentItemInputSchema, {
        message: 'Las filas de medición deben ser una lista',
      })
      .max(
        PLAN_ASSESSMENT_MAX_ITEMS_PER_ATTRIBUTE,
        `Un atributo admite como máximo ${PLAN_ASSESSMENT_MAX_ITEMS_PER_ATTRIBUTE} filas`,
      )
      .superRefine((items, ctx) => {
        const seen = new Set<string>();
        items.forEach((item, index) => {
          if (seen.has(item.measurementType)) {
            ctx.addIssue({
              code: 'custom',
              path: [index, 'measurementType'],
              message: `El tipo de medición «${item.measurementType}» está repetido`,
            });
          }
          seen.add(item.measurementType);
        });
      }),
  })
  .strict();

export type SavePlanAssessmentItemsRequest = z.infer<typeof savePlanAssessmentItemsRequestSchema>;
export type SavePlanAssessmentItemsInput = z.input<typeof savePlanAssessmentItemsRequestSchema>;

export const approvePlanAssessmentRequestSchema = z.object({}).strict();
export type ApprovePlanAssessmentRequest = z.infer<typeof approvePlanAssessmentRequestSchema>;

export const planAssessmentCourseSummarySchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
});

export const planAssessmentItemViewSchema = z.object({
  attributeId: z.string(),
  measurementType: measurementTypeSchema,
  focus: z.string(),
  weight: z.number().int().min(0).max(100),
  method: z.string(),
  courses: z.array(planAssessmentCourseSummarySchema),
  evidence: z.string(),
  responsible: z.string(),
  frequency: z.string(),
  target: z.number().int().min(0).max(100),
});

export const planAssessmentAlignedCourseSchema = z.object({
  attributeId: z.string(),
  courseId: z.string(),
  cycle: z.number().int(),
  code: z.string(),
  name: z.string(),
});

export const planAssessmentViewSchema = z.object({
  execution: z.object({
    id: z.string(),
    name: z.string(),
    status: z.string(),
  }),
  semester: z.object({
    id: z.string(),
    code: z.string(),
  }),
  catalogVersion: z.object({
    id: z.string(),
    number: z.number().int(),
  }),
  plan: z
    .object({
      id: z.string(),
      status: planAssessmentStatusSchema,
      approvedAt: z.string().nullable(),
      approvedBy: z.string().nullable(),
    })
    .nullable(),
  defaults: z.object({
    directWeight: z.number().int().min(0).max(100),
    indirectWeight: z.number().int().min(0).max(100),
    target: z.number().int().min(0).max(100),
  }),
  attributes: z.array(
    z.object({
      id: z.string(),
      code: z.string(),
      name: z.string(),
      order: z.number().int(),
      weightSum: z.number().int(),
    }),
  ),
  items: z.array(planAssessmentItemViewSchema),
  alignedCourses: z.array(planAssessmentAlignedCourseSchema),
});

export type PlanAssessmentViewDto = z.infer<typeof planAssessmentViewSchema>;

export const getPlanAssessmentResponseSchema = z.object({
  view: planAssessmentViewSchema,
});
export type GetPlanAssessmentResponse = z.infer<typeof getPlanAssessmentResponseSchema>;

export const openPlanAssessmentResponseSchema = z.object({
  view: planAssessmentViewSchema,
  created: z.boolean(),
});
export type OpenPlanAssessmentResponse = z.infer<typeof openPlanAssessmentResponseSchema>;

export const savePlanAssessmentItemsResponseSchema = z.object({
  view: planAssessmentViewSchema,
  changed: z.boolean(),
});
export type SavePlanAssessmentItemsResponse = z.infer<typeof savePlanAssessmentItemsResponseSchema>;

export const approvePlanAssessmentResponseSchema = z.object({
  view: planAssessmentViewSchema,
});
export type ApprovePlanAssessmentResponse = z.infer<typeof approvePlanAssessmentResponseSchema>;
