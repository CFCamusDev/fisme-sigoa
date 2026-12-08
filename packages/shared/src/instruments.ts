import { z } from 'zod';

export const INSTRUMENT_ID_MAX_LENGTH = 64;
export const INSTRUMENT_TITLE_MAX_LENGTH = 120;
export const INSTRUMENT_MIN_CRITERIA = 1;
export const INSTRUMENT_MAX_CRITERIA = 30;
export const INSTRUMENT_CRITERION_DESCRIPTION_MAX_LENGTH = 500;
export const INSTRUMENT_RUBRIC_MIN_LEVELS = 2;
export const INSTRUMENT_RUBRIC_MAX_LEVELS = 10;
export const INSTRUMENT_LEVEL_LABEL_MAX_LENGTH = 60;
export const INSTRUMENT_LEVEL_DESCRIPTOR_MAX_LENGTH = 500;
export const INSTRUMENT_MIN_SCORE = 0;
export const INSTRUMENT_MAX_SCORE = 100;
export const INSTRUMENT_LIST_DEFAULT_PAGE = 1;
export const INSTRUMENT_LIST_DEFAULT_PAGE_SIZE = 20;
export const INSTRUMENT_LIST_MAX_PAGE_SIZE = 50;
export const INSTRUMENT_OBSERVATION_MAX_LENGTH = 1000;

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
      INSTRUMENT_ID_MAX_LENGTH,
      `El identificador ${label} no puede superar ${INSTRUMENT_ID_MAX_LENGTH} caracteres`,
    )
    .refine((value) => !hasControlCharacters(value), {
      message: `El identificador ${label} no puede contener caracteres de control`,
    });
}

function requiredTextSchema(label: string, maxLength: number) {
  return z
    .string({ message: `El campo ${label} es obligatorio` })
    .trim()
    .min(1, `El campo ${label} es obligatorio`)
    .max(maxLength, `El campo ${label} no puede superar ${maxLength} caracteres`)
    .refine((value) => !hasControlCharacters(value), {
      message: `El campo ${label} no puede contener caracteres de control`,
    });
}

function optionalDescriptorSchema() {
  return z
    .string({ message: 'El descriptor debe ser una cadena de texto' })
    .trim()
    .max(
      INSTRUMENT_LEVEL_DESCRIPTOR_MAX_LENGTH,
      `El descriptor no puede superar ${INSTRUMENT_LEVEL_DESCRIPTOR_MAX_LENGTH} caracteres`,
    )
    .refine((value) => !hasControlCharacters(value), {
      message: 'El descriptor no puede contener caracteres de control',
    })
    .optional()
    .default('');
}

export const instrumentTypeSchema = z.enum(['RUBRIC', 'CHECKLIST', 'OBSERVATION_GUIDE']);
export type InstrumentTypeDto = z.infer<typeof instrumentTypeSchema>;

export const instrumentStatusSchema = z.enum([
  'DRAFT',
  'PENDING_APPROVAL',
  'RETURNED',
  'APPROVED',
  'OBSOLETE',
]);
export type InstrumentStatusDto = z.infer<typeof instrumentStatusSchema>;

export const instrumentParamsSchema = z
  .object({
    id: idSchema('del instrumento'),
  })
  .strict();
export type InstrumentParamsDto = z.infer<typeof instrumentParamsSchema>;

export const createInstrumentRequestSchema = z
  .object({
    courseOfferingId: idSchema('del curso del semestre'),
    type: instrumentTypeSchema,
    title: requiredTextSchema('título', INSTRUMENT_TITLE_MAX_LENGTH),
  })
  .strict();
export type CreateInstrumentRequestDto = z.infer<typeof createInstrumentRequestSchema>;

export const criterionLevelInputSchema = z
  .object({
    label: requiredTextSchema('etiqueta', INSTRUMENT_LEVEL_LABEL_MAX_LENGTH),
    descriptor: optionalDescriptorSchema(),
    score: z
      .number({ message: 'El puntaje debe ser un número entero' })
      .int('El puntaje debe ser un número entero')
      .min(INSTRUMENT_MIN_SCORE, `El puntaje mínimo es ${INSTRUMENT_MIN_SCORE}`)
      .max(INSTRUMENT_MAX_SCORE, `El puntaje máximo es ${INSTRUMENT_MAX_SCORE}`),
  })
  .strict();
export type CriterionLevelInputDto = z.infer<typeof criterionLevelInputSchema>;

export const instrumentCriterionInputSchema = z
  .object({
    id: idSchema('del criterio').optional(),
    description: requiredTextSchema(
      'descripción del criterio',
      INSTRUMENT_CRITERION_DESCRIPTION_MAX_LENGTH,
    ),
    levels: z
      .array(criterionLevelInputSchema)
      .min(
        INSTRUMENT_RUBRIC_MIN_LEVELS,
        `Cada criterio debe tener al menos ${INSTRUMENT_RUBRIC_MIN_LEVELS} niveles`,
      )
      .max(
        INSTRUMENT_RUBRIC_MAX_LEVELS,
        `Cada criterio admite como máximo ${INSTRUMENT_RUBRIC_MAX_LEVELS} niveles`,
      ),
  })
  .strict();
export type InstrumentCriterionInputDto = z.infer<typeof instrumentCriterionInputSchema>;

export const saveInstrumentCriteriaRequestSchema = z
  .object({
    criteria: z
      .array(instrumentCriterionInputSchema)
      .min(
        INSTRUMENT_MIN_CRITERIA,
        `El instrumento debe tener al menos ${INSTRUMENT_MIN_CRITERIA} criterio`,
      )
      .max(
        INSTRUMENT_MAX_CRITERIA,
        `El instrumento admite como máximo ${INSTRUMENT_MAX_CRITERIA} criterios`,
      ),
  })
  .strict();
export type SaveInstrumentCriteriaRequestDto = z.infer<typeof saveInstrumentCriteriaRequestSchema>;

export const copyInstrumentRequestSchema = z
  .object({
    courseOfferingId: idSchema('del curso del semestre'),
    title: requiredTextSchema('título', INSTRUMENT_TITLE_MAX_LENGTH).optional(),
  })
  .strict();
export type CopyInstrumentRequestDto = z.infer<typeof copyInstrumentRequestSchema>;

export const criterionLevelDtoSchema = z
  .object({
    id: z.string(),
    order: z.number().int().min(1),
    label: z.string(),
    descriptor: z.string(),
    score: z.number().int().min(INSTRUMENT_MIN_SCORE).max(INSTRUMENT_MAX_SCORE),
  })
  .strict();
export type CriterionLevelDto = z.infer<typeof criterionLevelDtoSchema>;

export const instrumentCriterionDtoSchema = z
  .object({
    id: z.string(),
    order: z.number().int().min(1),
    description: z.string(),
    levels: z.array(criterionLevelDtoSchema),
  })
  .strict();
export type InstrumentCriterionDto = z.infer<typeof instrumentCriterionDtoSchema>;

export const instrumentObservationDtoSchema = z
  .object({
    id: z.string(),
    comment: z.string(),
    observedAt: z.string(),
  })
  .strict();
export type InstrumentObservationDto = z.infer<typeof instrumentObservationDtoSchema>;

export const instrumentDtoSchema = z
  .object({
    id: z.string(),
    courseOfferingId: z.string().nullable(),
    exampleCode: z.string().nullable(),
    type: instrumentTypeSchema,
    title: z.string(),
    version: z.number().int().min(1),
    status: instrumentStatusSchema,
    maxScore: z.number().int().min(0),
    sourceInstrumentId: z.string().nullable(),
    observation: instrumentObservationDtoSchema.nullable().default(null),
    criteria: z.array(instrumentCriterionDtoSchema),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();
export type InstrumentDto = z.infer<typeof instrumentDtoSchema>;

export const saveInstrumentCriteriaResponseSchema = z
  .object({
    instrument: instrumentDtoSchema,
    changed: z.boolean(),
  })
  .strict();
export type SaveInstrumentCriteriaResponseDto = z.infer<
  typeof saveInstrumentCriteriaResponseSchema
>;

export const listInstrumentsQuerySchema = z
  .object({
    courseOfferingId: idSchema('del curso del semestre').optional(),
    examples: z
      .enum(['true', 'false'])
      .transform((value) => value === 'true')
      .optional(),
    page: z.coerce
      .number({ message: 'La página debe ser un número entero' })
      .int('La página debe ser un número entero')
      .min(1, 'La página mínima es 1')
      .default(INSTRUMENT_LIST_DEFAULT_PAGE),
    pageSize: z.coerce
      .number({ message: 'El tamaño de página debe ser un número entero' })
      .int('El tamaño de página debe ser un número entero')
      .min(1, 'El tamaño de página mínimo es 1')
      .max(
        INSTRUMENT_LIST_MAX_PAGE_SIZE,
        `El tamaño de página máximo es ${INSTRUMENT_LIST_MAX_PAGE_SIZE}`,
      )
      .default(INSTRUMENT_LIST_DEFAULT_PAGE_SIZE),
  })
  .strict()
  .refine(
    (value) => {
      const hasCourse = value.courseOfferingId !== undefined;
      const hasExamples = value.examples === true;
      return hasCourse !== hasExamples;
    },
    {
      message: 'Debes indicar exactamente uno de courseOfferingId o examples=true.',
    },
  );
export type ListInstrumentsQueryDto = z.infer<typeof listInstrumentsQuerySchema>;

export const instrumentSummaryDtoSchema = z
  .object({
    id: z.string(),
    type: instrumentTypeSchema,
    title: z.string(),
    version: z.number().int().min(1),
    status: instrumentStatusSchema,
    maxScore: z.number().int().min(0),
    exampleCode: z.string().nullable(),
    criteriaCount: z.number().int().min(0),
    updatedAt: z.string(),
  })
  .strict();
export type InstrumentSummaryDto = z.infer<typeof instrumentSummaryDtoSchema>;

export const instrumentCourseOfferingSummarySchema = z
  .object({
    id: z.string(),
    courseName: z.string(),
    semesterCode: z.string(),
  })
  .strict();
export type InstrumentCourseOfferingSummaryDto = z.infer<
  typeof instrumentCourseOfferingSummarySchema
>;

export const listInstrumentsResponseSchema = z
  .object({
    courseOffering: instrumentCourseOfferingSummarySchema.nullable(),
    items: z.array(instrumentSummaryDtoSchema),
    total: z.number().int().min(0),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
  })
  .strict();
export type ListInstrumentsResponseDto = z.infer<typeof listInstrumentsResponseSchema>;

export const submitInstrumentRequestSchema = z.object({}).strict();
export type SubmitInstrumentRequestDto = z.infer<typeof submitInstrumentRequestSchema>;

export const approveInstrumentRequestSchema = z.object({}).strict();
export type ApproveInstrumentRequestDto = z.infer<typeof approveInstrumentRequestSchema>;

export const observeInstrumentRequestSchema = z
  .object({
    comment: requiredTextSchema('comentario', INSTRUMENT_OBSERVATION_MAX_LENGTH),
  })
  .strict();
export type ObserveInstrumentRequestDto = z.infer<typeof observeInstrumentRequestSchema>;

export const instrumentTransitionResponseSchema = z
  .object({
    id: z.string(),
    status: instrumentStatusSchema,
    version: z.number().int().min(1),
    updatedAt: z.string(),
    observation: instrumentObservationDtoSchema.nullable(),
  })
  .strict();
export type InstrumentTransitionResponseDto = z.infer<typeof instrumentTransitionResponseSchema>;

export const pendingInstrumentsQuerySchema = z
  .object({
    page: z.coerce
      .number({ message: 'La página debe ser un número entero' })
      .int('La página debe ser un número entero')
      .min(1, 'La página mínima es 1')
      .default(INSTRUMENT_LIST_DEFAULT_PAGE),
    pageSize: z.coerce
      .number({ message: 'El tamaño de página debe ser un número entero' })
      .int('El tamaño de página debe ser un número entero')
      .min(1, 'El tamaño de página mínimo es 1')
      .max(
        INSTRUMENT_LIST_MAX_PAGE_SIZE,
        `El tamaño de página máximo es ${INSTRUMENT_LIST_MAX_PAGE_SIZE}`,
      )
      .default(INSTRUMENT_LIST_DEFAULT_PAGE_SIZE),
  })
  .strict();
export type PendingInstrumentsQueryDto = z.infer<typeof pendingInstrumentsQuerySchema>;

export const pendingInstrumentItemDtoSchema = z
  .object({
    id: z.string(),
    courseOfferingId: z.string(),
    courseName: z.string(),
    semesterCode: z.string(),
    type: instrumentTypeSchema,
    title: z.string(),
    version: z.number().int().min(1),
    status: instrumentStatusSchema,
    maxScore: z.number().int().min(0),
    criteriaCount: z.number().int().min(0),
    updatedAt: z.string(),
  })
  .strict();
export type PendingInstrumentItemDto = z.infer<typeof pendingInstrumentItemDtoSchema>;

export const pendingInstrumentsResponseSchema = z
  .object({
    items: z.array(pendingInstrumentItemDtoSchema),
    total: z.number().int().min(0),
    page: z.number().int().min(1),
    pageSize: z.number().int().min(1),
  })
  .strict();
export type PendingInstrumentsResponseDto = z.infer<typeof pendingInstrumentsResponseSchema>;
