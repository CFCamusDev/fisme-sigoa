import { z } from 'zod';

export const IMPROVEMENT_ACTION_NAME_MAX = 200;
export const IMPROVEMENT_ACTION_DESCRIPTION_MAX = 4000;
export const IMPROVEMENT_ACTION_RESOURCES_MAX = 2000;
export const IMPROVEMENT_ACTION_GOALS_MAX = 2000;
export const IMPROVEMENT_ACTION_ID_MAX_LENGTH = 64;
export const IMPROVEMENT_ACTION_MAX_ATTRIBUTES = 12;
export const IMPROVEMENT_ACTION_MAX_OBJECTIVES = 4;
export const IMPROVEMENT_ACTION_PAGE_SIZE_DEFAULT = 20;
export const IMPROVEMENT_ACTION_PAGE_SIZE_MAX = 100;

export const improvementActionSourceTypeSchema = z.enum(['ATTRIBUTE_RESULT', 'MINUTES']);
export type ImprovementActionSourceTypeDto = z.infer<typeof improvementActionSourceTypeSchema>;

export const improvementActionStatusSchema = z.enum(['IDENTIFIED', 'APPROVED']);
export type ImprovementActionStatusDto = z.infer<typeof improvementActionStatusSchema>;

const idSchema = (label: string) =>
  z
    .string({ message: `Indica ${label}` })
    .trim()
    .min(1, `Indica ${label}`)
    .max(
      IMPROVEMENT_ACTION_ID_MAX_LENGTH,
      `El identificador no puede superar ${IMPROVEMENT_ACTION_ID_MAX_LENGTH} caracteres (${label})`,
    );

const textSchema = (label: string, max: number) =>
  z
    .string({ message: `Indica ${label}` })
    .trim()
    .min(1, `Indica ${label}`)
    .max(max, `El texto de ${label} no puede superar ${max} caracteres`);

/** Fecha calendario `AAAA-MM-DD` que existe de verdad (rechaza, p. ej., 2027-02-30). */
export const improvementActionDateSchema = z
  .string({ message: 'El plazo debe ser una fecha' })
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'El plazo debe tener el formato AAAA-MM-DD')
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, 'El plazo no es una fecha válida');

const registrationFields = {
  name: textSchema('el nombre', IMPROVEMENT_ACTION_NAME_MAX),
  description: textSchema('la descripción', IMPROVEMENT_ACTION_DESCRIPTION_MAX),
  attributeIds: z
    .array(idSchema('el Atributo del Graduado'))
    .min(1, 'Indica al menos un Atributo del Graduado')
    .max(
      IMPROVEMENT_ACTION_MAX_ATTRIBUTES,
      `No puedes indicar más de ${IMPROVEMENT_ACTION_MAX_ATTRIBUTES} Atributos del Graduado`,
    ),
  objectiveIds: z
    .array(idSchema('el Objetivo Educacional'))
    .min(1, 'Indica al menos un Objetivo Educacional')
    .max(
      IMPROVEMENT_ACTION_MAX_OBJECTIVES,
      `No puedes indicar más de ${IMPROVEMENT_ACTION_MAX_OBJECTIVES} Objetivos Educacionales`,
    ),
  deadline: improvementActionDateSchema,
  resources: textSchema('los recursos', IMPROVEMENT_ACTION_RESOURCES_MAX),
  goals: textSchema('las metas', IMPROVEMENT_ACTION_GOALS_MAX),
  responsibleMemberId: idSchema('el responsable'),
};

/**
 * Cuerpo de `POST /improvement-actions` (RF-064, RN-090): el origen es un resultado de AG o un acta,
 * y solo se admite el identificador que corresponde a su tipo. El código lo genera el servidor (RN-091).
 */
export const registerImprovementActionRequestSchema = z.discriminatedUnion('sourceType', [
  z
    .object({
      sourceType: z.literal('ATTRIBUTE_RESULT'),
      attributeResultId: idSchema('el resultado de origen'),
      ...registrationFields,
    })
    .strict(),
  z
    .object({
      sourceType: z.literal('MINUTES'),
      minutesId: idSchema('el acta de origen'),
      ...registrationFields,
    })
    .strict(),
]);
export type RegisterImprovementActionRequestDto = z.infer<
  typeof registerImprovementActionRequestSchema
>;

export const improvementActionSchema = z
  .object({
    id: z.string(),
    code: z.string(),
    year: z.number().int(),
    sequence: z.number().int(),
    sourceType: improvementActionSourceTypeSchema,
    attributeResultId: z.string().nullable(),
    minutesId: z.string().nullable(),
    name: z.string(),
    description: z.string(),
    attributeIds: z.array(z.string()),
    objectiveIds: z.array(z.string()),
    deadline: improvementActionDateSchema,
    resources: z.string(),
    goals: z.string(),
    responsibleMemberId: z.string(),
    status: improvementActionStatusSchema,
    planId: z.string().nullable(),
    createdAt: z.string().datetime(),
  })
  .strict();
export type ImprovementActionDto = z.infer<typeof improvementActionSchema>;

/** Respuesta `201` de `POST /improvement-actions`. */
export const registerImprovementActionResponseSchema = improvementActionSchema;
export type RegisterImprovementActionResponseDto = ImprovementActionDto;

const queryBooleanSchema = z.preprocess(
  (value) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return value;
  },
  z.boolean({ message: 'El filtro withoutPlan debe ser booleano' }),
);

/** Consulta `GET /improvement-actions`: paginación acotada y filtros cerrados. */
export const listImprovementActionsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .min(1)
      .max(IMPROVEMENT_ACTION_PAGE_SIZE_MAX)
      .default(IMPROVEMENT_ACTION_PAGE_SIZE_DEFAULT),
    status: improvementActionStatusSchema.optional(),
    attributeResultId: idSchema('el resultado de origen').optional(),
    withoutPlan: queryBooleanSchema.optional(),
  })
  .strict();
export type ListImprovementActionsQueryDto = z.infer<typeof listImprovementActionsQuerySchema>;

export const listImprovementActionsResponseSchema = z
  .object({
    items: z.array(improvementActionSchema),
    total: z.number().int().min(0),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
  })
  .strict();
export type ListImprovementActionsResponseDto = z.infer<
  typeof listImprovementActionsResponseSchema
>;
