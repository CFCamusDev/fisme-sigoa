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
