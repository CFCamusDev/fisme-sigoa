import { z } from 'zod';
import { responseChannelSchema } from './public-survey-responses.js';
import { sessionModalitySchema } from './sessions.js';
import { stakeholderListTypeSchema } from './stakeholder-lists.js';
import { stakeholderDtoSchema, stakeholderIdParamsSchema } from './stakeholders.js';

/** Estados de un acta (HU-042); hoy solo definen la forma del contrato. */
export const STAKEHOLDER_HISTORY_MINUTES_STATUSES = ['DRAFT', 'IN_REVIEW', 'SIGNED'] as const;
export const stakeholderHistoryMinutesStatusSchema = z.enum(STAKEHOLDER_HISTORY_MINUTES_STATUSES, {
  message: 'El estado del acta no es válido',
});
export type StakeholderHistoryMinutesStatus = z.infer<typeof stakeholderHistoryMinutesStatusSchema>;

const idSchema = z.string().min(1);
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** `GET /stakeholders/:id/history` (HU-024, RF-024): solo el identificador de la ruta. */
export const stakeholderHistoryParamsSchema = stakeholderIdParamsSchema;
export type StakeholderHistoryParams = z.infer<typeof stakeholderHistoryParamsSchema>;

/** La consulta no admite parámetros: cualquier campo desconocido se rechaza. */
export const stakeholderHistoryQuerySchema = z.object({}).strict();
export type StakeholderHistoryQuery = z.infer<typeof stakeholderHistoryQuerySchema>;

export const stakeholderHistoryListSchema = z
  .object({
    listId: idSchema,
    type: stakeholderListTypeSchema,
    studyPlanNumber: z.string().min(1).nullable(),
    version: z.string().min(1).nullable(),
    position: z.string().min(1).nullable(),
  })
  .strict();
export type StakeholderHistoryList = z.infer<typeof stakeholderHistoryListSchema>;

export const stakeholderHistorySessionSchema = z
  .object({
    sessionId: idSchema,
    sessionDate: isoDateSchema,
    startTime: z.string().min(1),
    modality: sessionModalitySchema,
    stakeholderType: stakeholderListTypeSchema,
    position: z.string().min(1).nullable(),
  })
  .strict();
export type StakeholderHistorySession = z.infer<typeof stakeholderHistorySessionSchema>;

/** Encuesta respondida: nunca incluye las respuestas ni lo declarado por el respondiente. */
export const stakeholderHistorySurveySchema = z
  .object({
    surveyId: idSchema,
    title: z.string().min(1),
    sessionId: idSchema,
    sessionDate: isoDateSchema,
    submittedAt: z.string().datetime(),
    channel: responseChannelSchema,
  })
  .strict();
export type StakeholderHistorySurvey = z.infer<typeof stakeholderHistorySurveySchema>;

export const stakeholderHistoryMinutesSchema = z
  .object({
    minutesId: idSchema,
    number: z.string().min(1),
    sessionId: idSchema,
    sessionDate: isoDateSchema,
    status: stakeholderHistoryMinutesStatusSchema,
  })
  .strict();
export type StakeholderHistoryMinutes = z.infer<typeof stakeholderHistoryMinutesSchema>;

export const stakeholderHistoryYearSchema = z
  .object({
    year: z.number().int().min(1900).max(2200),
    lists: z.array(stakeholderHistoryListSchema),
    sessions: z.array(stakeholderHistorySessionSchema),
    surveys: z.array(stakeholderHistorySurveySchema),
    minutes: z.array(stakeholderHistoryMinutesSchema),
  })
  .strict();
export type StakeholderHistoryYear = z.infer<typeof stakeholderHistoryYearSchema>;

export const stakeholderHistoryResponseSchema = z
  .object({
    stakeholder: stakeholderDtoSchema,
    years: z.array(stakeholderHistoryYearSchema),
  })
  .strict();
export type StakeholderHistoryResponse = z.infer<typeof stakeholderHistoryResponseSchema>;
