import { z } from 'zod';

export const MEASUREMENT_ID_MAX_LENGTH = 64;
export const TEACHER_COMMENT_MAX_LENGTH = 1000;
export const NOT_EVALUATED_DETAIL_MAX_LENGTH = 200;
export const MEASUREMENT_MAX_SCORES_PER_REQUEST = 30;

export const COURSE_MEASUREMENT_STATUSES = ['IN_PROGRESS'] as const;
export const STUDENT_RECORD_STATUSES = ['PENDING', 'EVALUATED', 'NOT_EVALUATED'] as const;
export const NOT_EVALUATED_REASONS = ['DID_NOT_SUBMIT', 'DISABLED', 'WITHDRAWN', 'OTHER'] as const;

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 32 || code === 127) {
      return true;
    }
  }
  return false;
}

function hasControlCharactersExceptNewline(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if ((code < 32 && code !== 10 && code !== 13) || code === 127) {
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
      MEASUREMENT_ID_MAX_LENGTH,
      `El identificador ${label} no puede superar ${MEASUREMENT_ID_MAX_LENGTH} caracteres`,
    )
    .refine((value) => !hasControlCharacters(value), {
      message: `El identificador ${label} no puede contener caracteres de control`,
    });
}

function optionalNormalizedTextSchema(label: string, maxLength: number) {
  return z
    .string({ message: `El campo ${label} debe ser una cadena de texto` })
    .trim()
    .max(maxLength, `El campo ${label} no puede superar ${maxLength} caracteres`)
    .refine((value) => !hasControlCharactersExceptNewline(value), {
      message: `El campo ${label} no puede contener caracteres de control`,
    })
    .transform((value) => (value.length === 0 ? null : value))
    .nullable()
    .optional();
}

export const courseMeasurementStatusSchema = z.enum(COURSE_MEASUREMENT_STATUSES);
export type CourseMeasurementStatusDto = z.infer<typeof courseMeasurementStatusSchema>;

export const studentRecordStatusSchema = z.enum(STUDENT_RECORD_STATUSES);
export type StudentRecordStatusDto = z.infer<typeof studentRecordStatusSchema>;

export const notEvaluatedReasonSchema = z.enum(NOT_EVALUATED_REASONS);
export type NotEvaluatedReasonDto = z.infer<typeof notEvaluatedReasonSchema>;

export const initiateMeasurementParamsSchema = z
  .object({
    id: idSchema('del curso del semestre'),
  })
  .strict();
export type InitiateMeasurementParamsDto = z.infer<typeof initiateMeasurementParamsSchema>;

export const initiateMeasurementRequestSchema = z
  .object({
    instrumentId: idSchema('del instrumento'),
  })
  .strict();
export type InitiateMeasurementRequestDto = z.infer<typeof initiateMeasurementRequestSchema>;

export const registerScoresParamsSchema = z
  .object({
    id: idSchema('de la medición'),
    studentId: idSchema('del estudiante'),
  })
  .strict();
export type RegisterScoresParamsDto = z.infer<typeof registerScoresParamsSchema>;

export const scoreSelectionItemSchema = z
  .object({
    criterionId: idSchema('del criterio'),
    levelId: idSchema('del nivel').nullable(),
  })
  .strict();
export type ScoreSelectionItemDto = z.infer<typeof scoreSelectionItemSchema>;

export const registerScoresRequestSchema = z
  .object({
    scores: z
      .array(scoreSelectionItemSchema)
      .max(
        MEASUREMENT_MAX_SCORES_PER_REQUEST,
        `No se pueden enviar más de ${MEASUREMENT_MAX_SCORES_PER_REQUEST} puntajes por solicitud`,
      )
      .default([]),
    teacherComment: optionalNormalizedTextSchema(
      'comentario del docente',
      TEACHER_COMMENT_MAX_LENGTH,
    ),
  })
  .strict()
  .superRefine((data, ctx) => {
    const seen = new Set<string>();
    for (let index = 0; index < data.scores.length; index += 1) {
      const criterionId = data.scores[index]!.criterionId;
      if (seen.has(criterionId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['scores', index, 'criterionId'],
          message: `El criterio «${criterionId}» está repetido en la solicitud`,
        });
      }
      seen.add(criterionId);
    }

    const hasComment =
      data.teacherComment !== undefined &&
      data.teacherComment !== null &&
      data.teacherComment.length > 0;
    if (data.scores.length === 0 && !hasComment) {
      ctx.addIssue({
        code: 'custom',
        path: ['scores'],
        message: 'Debes enviar al menos un puntaje o un comentario del docente',
      });
    }
  });
export type RegisterScoresRequestDto = z.infer<typeof registerScoresRequestSchema>;

export const markNotEvaluatedRequestSchema = z
  .object({
    reason: notEvaluatedReasonSchema,
    detail: optionalNormalizedTextSchema('detalle del motivo', NOT_EVALUATED_DETAIL_MAX_LENGTH),
    teacherComment: optionalNormalizedTextSchema(
      'comentario del docente',
      TEACHER_COMMENT_MAX_LENGTH,
    ),
  })
  .strict()
  .superRefine((data, ctx) => {
    const hasDetail = data.detail !== undefined && data.detail !== null && data.detail.length > 0;

    if (data.reason === 'OTHER' && !hasDetail) {
      ctx.addIssue({
        code: 'custom',
        path: ['detail'],
        message: 'Debes ingresar un detalle cuando el motivo es «Otro»',
      });
    }

    if (data.reason !== 'OTHER' && hasDetail) {
      ctx.addIssue({
        code: 'custom',
        path: ['detail'],
        message: 'Solo se permite ingresar un detalle cuando el motivo es «Otro»',
      });
    }
  });
export type MarkNotEvaluatedRequestDto = z.infer<typeof markNotEvaluatedRequestSchema>;

export const courseMeasurementSummarySchema = z
  .object({
    id: z.string(),
    courseOfferingId: z.string(),
    instrumentId: z.string(),
    status: courseMeasurementStatusSchema,
    createdAt: z.string(),
  })
  .strict();
export type CourseMeasurementSummaryDto = z.infer<typeof courseMeasurementSummarySchema>;

export const initiateMeasurementResponseSchema = z
  .object({
    measurement: courseMeasurementSummarySchema,
    created: z.boolean(),
    studentsLoaded: z.number().int().min(0),
    studentsTotal: z.number().int().min(0),
  })
  .strict();
export type InitiateMeasurementResponseDto = z.infer<typeof initiateMeasurementResponseSchema>;

export const indicatorResultSchema = z
  .object({
    indicatorId: z.string(),
    code: z.string(),
    attributeId: z.string(),
    rawScore: z.number().nullable(),
    maxScore: z.number().min(0),
    normalizedScore: z.number().nullable(),
    achieved: z.boolean().nullable(),
  })
  .strict();
export type IndicatorResultDto = z.infer<typeof indicatorResultSchema>;

export const criterionScoreDtoSchema = z
  .object({
    criterionId: z.string(),
    levelId: z.string(),
    score: z.number().int().min(0),
  })
  .strict();
export type CriterionScoreDto = z.infer<typeof criterionScoreDtoSchema>;

export const studentRecordResponseSchema = z
  .object({
    id: z.string(),
    measurementId: z.string(),
    studentId: z.string(),
    status: studentRecordStatusSchema,
    notEvaluatedReason: notEvaluatedReasonSchema.nullable(),
    notEvaluatedDetail: z.string().nullable(),
    teacherComment: z.string().nullable(),
    scores: z.array(criterionScoreDtoSchema),
    indicatorResults: z.array(indicatorResultSchema),
    threshold: z.number().min(0).max(20),
    updatedAt: z.string(),
  })
  .strict();
export type StudentRecordResponseDto = z.infer<typeof studentRecordResponseSchema>;
