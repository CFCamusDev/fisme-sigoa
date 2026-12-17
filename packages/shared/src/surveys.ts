import { z } from 'zod';
import { processTypeSchema } from './process-executions.js';
import { minLengthMessage } from './validation-messages.js';

export const SURVEY_STATUSES = ['DRAFT', 'PUBLISHED', 'CLOSED'] as const;
export type SurveyStatusValue = (typeof SURVEY_STATUSES)[number];

export const SURVEY_SECTION_KINDS = ['RESPONDENT', 'PROCESS', 'OPEN'] as const;
export type SurveySectionKindValue = (typeof SURVEY_SECTION_KINDS)[number];

export const SURVEY_QUESTION_TYPES = [
  'RESPONDENT_NAME',
  'RESPONDENT_DNI',
  'RESPONDENT_POSITION',
  'DECLARATION',
  'OE',
  'AG',
  'OPEN',
] as const;
export type SurveyQuestionTypeValue = (typeof SURVEY_QUESTION_TYPES)[number];

export const SURVEY_ID_MAX_LENGTH = 64;
export const SURVEY_TITLE_MAX_LENGTH = 150;
export const SURVEY_QUESTION_TEXT_MAX_LENGTH = 2000;
export const SURVEY_MAX_EXECUTIONS = 10;
export const SURVEY_MAX_SECTIONS = 20;
export const SURVEY_MAX_QUESTIONS_PER_SECTION = 100;
export const SURVEY_MAX_PER_SESSION = 20;
export const SURVEY_CLOSE_REASON_MIN_LENGTH = 10;
export const SURVEY_CLOSE_REASON_MAX_LENGTH = 500;

export const surveyStatusSchema = z.enum(SURVEY_STATUSES, {
  message: 'El estado de la encuesta debe ser DRAFT, PUBLISHED o CLOSED',
});

export const surveySectionKindSchema = z.enum(SURVEY_SECTION_KINDS, {
  message: 'La clase de sección debe ser RESPONDENT, PROCESS u OPEN',
});

export const surveyQuestionTypeSchema = z.enum(SURVEY_QUESTION_TYPES, {
  message: 'El tipo de pregunta no es válido',
});

const identifierSchema = z
  .string()
  .trim()
  .min(1, 'El identificador es obligatorio')
  .max(
    SURVEY_ID_MAX_LENGTH,
    `El identificador no puede superar ${SURVEY_ID_MAX_LENGTH} caracteres`,
  );

export const surveyTitleSchema = z
  .string()
  .trim()
  .min(1, 'El título de la encuesta es obligatorio')
  .max(
    SURVEY_TITLE_MAX_LENGTH,
    `El título de la encuesta no puede superar ${SURVEY_TITLE_MAX_LENGTH} caracteres`,
  );

export const surveyQuestionTextSchema = z
  .string()
  .trim()
  .min(1, 'El texto de la pregunta es obligatorio')
  .max(
    SURVEY_QUESTION_TEXT_MAX_LENGTH,
    `El texto de la pregunta no puede superar ${SURVEY_QUESTION_TEXT_MAX_LENGTH} caracteres`,
  );

const executionIdsSchema = z
  .array(identifierSchema)
  .min(1, 'Debes seleccionar al menos una ejecución de proceso')
  .max(SURVEY_MAX_EXECUTIONS, `No puedes seleccionar más de ${SURVEY_MAX_EXECUTIONS} ejecuciones`)
  .refine((ids) => new Set(ids).size === ids.length, 'No se permiten ejecuciones repetidas');

export const createSurveyRequestSchema = z
  .object({
    title: surveyTitleSchema,
    executionIds: executionIdsSchema.optional(),
  })
  .strict();

export type CreateSurveyRequest = z.infer<typeof createSurveyRequestSchema>;

export const surveyQuestionIdParamSchema = z
  .object({
    id: identifierSchema,
  })
  .strict();

export type SurveyQuestionIdParam = z.infer<typeof surveyQuestionIdParamSchema>;

export const surveyIdParamSchema = z
  .object({
    id: identifierSchema,
  })
  .strict();

export type SurveyIdParam = z.infer<typeof surveyIdParamSchema>;

export const updateSurveyQuestionRequestSchema = z
  .object({
    text: surveyQuestionTextSchema.optional(),
    scaleId: identifierSchema.nullable().optional(),
    required: z.boolean().optional(),
  })
  .strict()
  .refine(
    (data) => data.text !== undefined || data.scaleId !== undefined || data.required !== undefined,
    { message: 'Debes enviar al menos un campo para actualizar la pregunta' },
  );

export type UpdateSurveyQuestionRequest = z.infer<typeof updateSurveyQuestionRequestSchema>;

const reorderSectionItemSchema = z
  .object({
    id: identifierSchema,
    questionIds: z
      .array(identifierSchema)
      .max(
        SURVEY_MAX_QUESTIONS_PER_SECTION,
        `Una sección no puede tener más de ${SURVEY_MAX_QUESTIONS_PER_SECTION} preguntas`,
      )
      .refine((ids) => new Set(ids).size === ids.length, 'No se permiten preguntas repetidas'),
  })
  .strict();

export const reorderSurveyRequestSchema = z
  .object({
    sections: z
      .array(reorderSectionItemSchema)
      .min(1, 'Debes enviar al menos una sección')
      .max(SURVEY_MAX_SECTIONS, `No se permiten más de ${SURVEY_MAX_SECTIONS} secciones`)
      .refine(
        (sections) => new Set(sections.map((section) => section.id)).size === sections.length,
        'No se permiten secciones repetidas',
      ),
  })
  .strict();

export type ReorderSurveyRequest = z.infer<typeof reorderSurveyRequestSchema>;

export const publishSurveyRequestSchema = z.object({}).strict();

export type PublishSurveyRequest = z.infer<typeof publishSurveyRequestSchema>;

export const closeSurveyRequestSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(
        SURVEY_CLOSE_REASON_MIN_LENGTH,
        minLengthMessage('El motivo de cierre', SURVEY_CLOSE_REASON_MIN_LENGTH),
      )
      .max(
        SURVEY_CLOSE_REASON_MAX_LENGTH,
        `El motivo de cierre no puede superar ${SURVEY_CLOSE_REASON_MAX_LENGTH} caracteres`,
      )
      .optional(),
  })
  .strict();

export type CloseSurveyRequest = z.infer<typeof closeSurveyRequestSchema>;

export const surveyQuestionDtoSchema = z.object({
  id: z.string(),
  type: surveyQuestionTypeSchema,
  order: z.number().int().min(1),
  text: z.string(),
  officialStatement: z.string().nullable(),
  catalogItemCode: z.string().nullable(),
  scaleId: z.string().nullable(),
  scaleName: z.string().nullable(),
  required: z.boolean(),
});

export type SurveyQuestionDto = z.infer<typeof surveyQuestionDtoSchema>;

export const surveySectionDtoSchema = z.object({
  id: z.string(),
  kind: surveySectionKindSchema,
  title: z.string(),
  order: z.number().int().min(1),
  processExecutionId: z.string().nullable(),
  processType: processTypeSchema.nullable(),
  templateVersionId: z.string().nullable(),
  catalogVersionId: z.string().nullable(),
  questions: z.array(surveyQuestionDtoSchema),
});

export type SurveySectionDto = z.infer<typeof surveySectionDtoSchema>;

export const surveyDtoSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  title: z.string(),
  status: surveyStatusSchema,
  minParticipation: z.number().int().min(0),
  publishedAt: z.string().nullable(),
  closedAt: z.string().nullable(),
  closeReason: z.string().nullable(),
  sessionLinkActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
  sections: z.array(surveySectionDtoSchema),
});

export type SurveyDto = z.infer<typeof surveyDtoSchema>;

export const listSessionSurveysQuerySchema = z.object({}).strict();

export const listSessionSurveysResponseSchema = z.object({
  items: z.array(surveyDtoSchema),
});

export type ListSessionSurveysResponse = z.infer<typeof listSessionSurveysResponseSchema>;

export const setSessionLinkRequestSchema = z
  .object({
    enabled: z.boolean({ error: 'Indica si el enlace de sesión debe estar activo.' }),
  })
  .strict();

export type SetSessionLinkRequest = z.infer<typeof setSessionLinkRequestSchema>;

export const sessionLinkResponseSchema = z.object({
  surveyId: z.string().min(1),
  active: z.boolean(),
  url: z.string().url().nullable(),
});

export type SessionLinkResponse = z.infer<typeof sessionLinkResponseSchema>;
