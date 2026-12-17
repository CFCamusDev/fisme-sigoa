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
export const ACTION_FOLLOW_UP_COMMENT_MAX = 2000;
export const ACTION_FOLLOW_UP_MAX_EVIDENCES = 5;
export const ACTION_FOLLOW_UP_EVIDENCE_URL_MAX = 500;
export const ACTION_FOLLOW_UP_EVIDENCE_DESCRIPTION_MAX = 200;
export const ACTION_REPORT_SUMMARY_MAX = 2000;
export const ACTION_REPORT_RESULTS_MAX = 2000;
export const ACTION_REPORT_MAX_EVIDENCES = 5;
export const ACTION_IMPACT_ASSESSMENT_MAX = 2000;

export const improvementActionSourceTypeSchema = z.enum(['ATTRIBUTE_RESULT', 'MINUTES']);
export type ImprovementActionSourceTypeDto = z.infer<typeof improvementActionSourceTypeSchema>;

export const improvementActionStatusSchema = z.enum([
  'IDENTIFIED',
  'APPROVED',
  'IN_PROGRESS',
  'IMPLEMENTED',
  'EVALUATED',
]);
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
    startedAt: z.string().datetime().nullable(),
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

/** Parámetro de ruta `:id` de las acciones de mejora (longitud acotada). */
export const improvementActionIdParamSchema = z
  .object({ id: idSchema('la acción de mejora') })
  .strict();
export type ImprovementActionIdParamDto = z.infer<typeof improvementActionIdParamSchema>;

/**
 * Cuerpo de `POST /improvement-actions/:id/advance` (RF-066, CA1). En esta HU solo se acepta pasar
 * a En ejecución; las transiciones a Implementada y Evaluada llegan con HU-067.
 */
export const advanceImprovementActionRequestSchema = z
  .object({
    targetStatus: z.literal('IN_PROGRESS', { message: 'El estado de destino no es válido' }),
  })
  .strict();
export type AdvanceImprovementActionRequestDto = z.infer<
  typeof advanceImprovementActionRequestSchema
>;

/** Respuesta `200` de `POST /improvement-actions/:id/advance`. */
export const advanceImprovementActionResponseSchema = improvementActionSchema;
export type AdvanceImprovementActionResponseDto = ImprovementActionDto;

const httpsUrlSchema = z
  .string({ message: 'Indica el enlace de la evidencia' })
  .trim()
  .min(1, 'Indica el enlace de la evidencia')
  .max(
    ACTION_FOLLOW_UP_EVIDENCE_URL_MAX,
    `El enlace no puede superar ${ACTION_FOLLOW_UP_EVIDENCE_URL_MAX} caracteres`,
  )
  .refine((value) => {
    try {
      return new URL(value).protocol === 'https:';
    } catch {
      return false;
    }
  }, 'El enlace de la evidencia debe ser una dirección https válida');

export const actionFollowUpEvidenceSchema = z
  .object({
    url: httpsUrlSchema,
    description: textSchema(
      'la descripción de la evidencia',
      ACTION_FOLLOW_UP_EVIDENCE_DESCRIPTION_MAX,
    ),
  })
  .strict();
export type ActionFollowUpEvidenceDto = z.infer<typeof actionFollowUpEvidenceSchema>;

/** Cuerpo de `POST /improvement-actions/:id/follow-ups` (RF-066, CA2): avance, comentario y evidencias. */
export const registerActionFollowUpRequestSchema = z
  .object({
    progressPercent: z
      .number({ message: 'Indica el avance' })
      .int('El avance debe ser un número entero')
      .min(0, 'El avance no puede ser menor que 0')
      .max(100, 'El avance no puede superar 100'),
    comment: textSchema('el comentario', ACTION_FOLLOW_UP_COMMENT_MAX),
    evidences: z
      .array(actionFollowUpEvidenceSchema, { message: 'Indica las evidencias' })
      .min(1, 'Indica al menos una evidencia')
      .max(
        ACTION_FOLLOW_UP_MAX_EVIDENCES,
        `No puedes indicar más de ${ACTION_FOLLOW_UP_MAX_EVIDENCES} evidencias`,
      ),
  })
  .strict();
export type RegisterActionFollowUpRequestDto = z.infer<typeof registerActionFollowUpRequestSchema>;

export const actionFollowUpSchema = z
  .object({
    id: z.string(),
    actionId: z.string(),
    progressPercent: z.number().int().min(0).max(100),
    comment: z.string(),
    evidences: z.array(z.object({ url: z.string(), description: z.string() }).strict()),
    createdBy: z.string(),
    createdAt: z.string().datetime(),
  })
  .strict();
export type ActionFollowUpDto = z.infer<typeof actionFollowUpSchema>;

/** Respuesta `201` de `POST /improvement-actions/:id/follow-ups`. */
export const registerActionFollowUpResponseSchema = actionFollowUpSchema;
export type RegisterActionFollowUpResponseDto = ActionFollowUpDto;

/** Cuerpo de `POST /improvement-actions/:id/report` (RF-067, CA1): resumen, resultados y de 1 a 5 evidencias. */
export const registerActionReportRequestSchema = z
  .object({
    summary: textSchema('el resumen', ACTION_REPORT_SUMMARY_MAX),
    results: textSchema('los resultados', ACTION_REPORT_RESULTS_MAX),
    evidences: z
      .array(actionFollowUpEvidenceSchema, { message: 'Indica las evidencias' })
      .min(1, 'Indica al menos una evidencia')
      .max(
        ACTION_REPORT_MAX_EVIDENCES,
        `No puedes indicar más de ${ACTION_REPORT_MAX_EVIDENCES} evidencias`,
      ),
  })
  .strict();
export type RegisterActionReportRequestDto = z.infer<typeof registerActionReportRequestSchema>;

export const actionReportSchema = z
  .object({
    id: z.string(),
    actionId: z.string(),
    summary: z.string(),
    results: z.string(),
    evidences: z.array(z.object({ url: z.string(), description: z.string() }).strict()),
    createdBy: z.string(),
    createdAt: z.string().datetime(),
  })
  .strict();
export type ActionReportDto = z.infer<typeof actionReportSchema>;

/** Respuesta `201` de `POST /improvement-actions/:id/report`: el informe y la acción ya Implementada. */
export const registerActionReportResponseSchema = z
  .object({ report: actionReportSchema, action: improvementActionSchema })
  .strict();
export type RegisterActionReportResponseDto = z.infer<typeof registerActionReportResponseSchema>;

/** Cuerpo de `POST /improvement-actions/:id/impact-evaluation` (RF-067, CA2): valoración del Comité. */
export const evaluateActionImpactRequestSchema = z
  .object({ assessment: textSchema('la valoración del impacto', ACTION_IMPACT_ASSESSMENT_MAX) })
  .strict();
export type EvaluateActionImpactRequestDto = z.infer<typeof evaluateActionImpactRequestSchema>;

export const actionImpactEvaluationSchema = z
  .object({
    id: z.string(),
    actionId: z.string(),
    assessment: z.string(),
    createdBy: z.string(),
    createdAt: z.string().datetime(),
  })
  .strict();
export type ActionImpactEvaluationDto = z.infer<typeof actionImpactEvaluationSchema>;

/** Respuesta `201` de `POST /improvement-actions/:id/impact-evaluation`. */
export const evaluateActionImpactResponseSchema = z
  .object({ evaluation: actionImpactEvaluationSchema, action: improvementActionSchema })
  .strict();
export type EvaluateActionImpactResponseDto = z.infer<typeof evaluateActionImpactResponseSchema>;

export const improvementActionResponsibleSummarySchema = z
  .object({
    id: z.string(),
    fullName: z.string(),
    degree: z.string(),
  })
  .strict();
export type ImprovementActionResponsibleSummaryDto = z.infer<
  typeof improvementActionResponsibleSummarySchema
>;

export const improvementActionObjectiveSummarySchema = z
  .object({
    id: z.string(),
    code: z.string(),
    statement: z.string(),
  })
  .strict();
export type ImprovementActionObjectiveSummaryDto = z.infer<
  typeof improvementActionObjectiveSummarySchema
>;

export const improvementActionAttributeSummarySchema = z
  .object({
    id: z.string(),
    code: z.string(),
    name: z.string(),
  })
  .strict();
export type ImprovementActionAttributeSummaryDto = z.infer<
  typeof improvementActionAttributeSummarySchema
>;

export const improvementActionSourceAttributeResultSummarySchema = z
  .object({
    attributeCode: z.string(),
    attributeName: z.string(),
    semesterCode: z.string(),
    combinedAchievement: z.number(),
    target: z.number().int(),
  })
  .strict();
export type ImprovementActionSourceAttributeResultSummaryDto = z.infer<
  typeof improvementActionSourceAttributeResultSummarySchema
>;

export const improvementActionSourceMinutesSummarySchema = z
  .object({
    id: z.string().min(1).max(IMPROVEMENT_ACTION_ID_MAX_LENGTH),
    sessionId: z.string().min(1).max(IMPROVEMENT_ACTION_ID_MAX_LENGTH),
    number: z.string(),
    status: z.enum(['DRAFT', 'IN_REVIEW', 'SIGNED', 'VOIDED']),
    replacedByNumber: z.string().nullable(),
  })
  .strict();
export type ImprovementActionSourceMinutesSummaryDto = z.infer<
  typeof improvementActionSourceMinutesSummarySchema
>;

export const improvementActionSourceSummarySchema = z
  .object({
    type: improvementActionSourceTypeSchema,
    attributeResult: improvementActionSourceAttributeResultSummarySchema.nullable(),
    minutes: improvementActionSourceMinutesSummarySchema.nullable(),
  })
  .strict();
export type ImprovementActionSourceSummaryDto = z.infer<
  typeof improvementActionSourceSummarySchema
>;

/**
 * Respuesta `200` de `GET /improvement-actions/:id`: la acción, sus referencias resueltas
 * (responsable, OE, AG y origen), su historial (el más reciente primero), su informe y su
 * evaluación del impacto (nulos mientras no existan).
 */
export const improvementActionDetailSchema = improvementActionSchema
  .extend({
    responsible: improvementActionResponsibleSummarySchema,
    objectives: z.array(improvementActionObjectiveSummarySchema),
    attributes: z.array(improvementActionAttributeSummarySchema),
    source: improvementActionSourceSummarySchema,
    followUps: z.array(actionFollowUpSchema),
    report: actionReportSchema.nullable(),
    impactEvaluation: actionImpactEvaluationSchema.nullable(),
  })
  .strict();
export type ImprovementActionDetailDto = z.infer<typeof improvementActionDetailSchema>;
