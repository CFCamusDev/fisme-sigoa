import { z } from 'zod';
import {
  courseMeasurementEmptyQuerySchema,
  courseMeasurementStatusSchema,
  MEASUREMENT_MAX_RECORDS,
  measurementTransitionParamsSchema,
  notEvaluatedReasonSchema,
} from './course-measurements.js';

/** Máximo de indicadores por Anexo 11 (RN-075: el número por AG es dinámico, 3 por defecto). */
export const ANNEX_11_MAX_INDICATORS = 20;
export const ANNEX_11_INDIRECT_UNAVAILABLE_TEXT = 'Sin medición indirecta registrada';

export const annex11ParamsSchema = measurementTransitionParamsSchema;
export type Annex11ParamsDto = z.infer<typeof annex11ParamsSchema>;

export const annex11QuerySchema = courseMeasurementEmptyQuerySchema;
export type Annex11QueryDto = z.infer<typeof annex11QuerySchema>;

const countSchema = z.number().int().min(0).max(MEASUREMENT_MAX_RECORDS);

export const annex11GeneralSchema = z
  .object({
    attributeName: z.string().nullable(),
    courseName: z.string(),
    cycleAndCurriculum: z.string(),
    evidence: z.string(),
    teacherName: z.string().nullable(),
    semesterCode: z.string(),
  })
  .strict();
export type Annex11GeneralDto = z.infer<typeof annex11GeneralSchema>;

export const annex11IndicatorSchema = z
  .object({
    indicatorId: z.string(),
    code: z.string(),
    achievedCount: countSchema,
    notAchievedCount: countSchema,
    evaluatedCount: countSchema,
    /** Nulo si no hubo estudiantes evaluados (RN-078). */
    percentage: z.number().min(0).max(100).nullable(),
  })
  .strict();
export type Annex11IndicatorDto = z.infer<typeof annex11IndicatorSchema>;

export const annex11StudentScoreSchema = z
  .object({
    indicatorId: z.string(),
    normalizedScore: z.number().min(0).max(20).nullable(),
    achieved: z.boolean().nullable(),
  })
  .strict();
export type Annex11StudentScoreDto = z.infer<typeof annex11StudentScoreSchema>;

export const annex11StudentSchema = z
  .object({
    number: z.number().int().min(1),
    studentId: z.string(),
    code: z.string(),
    fullName: z.string(),
    status: z.enum(['EVALUATED', 'NOT_EVALUATED']),
    notEvaluatedReason: notEvaluatedReasonSchema.nullable(),
    comment: z.string().nullable(),
    scores: z.array(annex11StudentScoreSchema).max(ANNEX_11_MAX_INDICATORS),
  })
  .strict();
export type Annex11StudentDto = z.infer<typeof annex11StudentSchema>;

export const annex11IndirectSchema = z
  .object({
    percentage: z.number().min(0).max(100),
  })
  .strict();
export type Annex11IndirectDto = z.infer<typeof annex11IndirectSchema>;

export const annex11ResponseSchema = z
  .object({
    measurement: z
      .object({
        id: z.string(),
        status: courseMeasurementStatusSchema,
      })
      .strict(),
    general: annex11GeneralSchema,
    threshold: z.number().min(0).max(20),
    goal: z.number().int().min(0).max(100),
    indicators: z.array(annex11IndicatorSchema).max(ANNEX_11_MAX_INDICATORS),
    /** Fila de medición indirecta: nulo mientras no exista un resultado registrado. */
    indirect: annex11IndirectSchema.nullable(),
    students: z.array(annex11StudentSchema).max(MEASUREMENT_MAX_RECORDS),
  })
  .strict();
export type Annex11ResponseDto = z.infer<typeof annex11ResponseSchema>;
