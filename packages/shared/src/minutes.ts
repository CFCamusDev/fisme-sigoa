import { z } from 'zod';
import { surveyResultItemSchema } from './survey-results.js';

/** Estados del acta (LS 5.7). HU-042 solo crea `DRAFT`; el resto llega con HUs posteriores. */
export const MINUTES_STATUSES = ['DRAFT', 'IN_REVIEW', 'SIGNED', 'VOIDED'] as const;
export const minutesStatusSchema = z.enum(MINUTES_STATUSES, {
  message: 'El estado del acta no es válido',
});
export type MinutesStatusValue = z.infer<typeof minutesStatusSchema>;

export const MINUTES_CONTRIBUTION_KINDS = ['OE', 'AG', 'OPEN_QUESTION'] as const;
export const minutesContributionKindSchema = z.enum(MINUTES_CONTRIBUTION_KINDS, {
  message: 'El tipo de aporte no es válido',
});
export type MinutesContributionKindValue = z.infer<typeof minutesContributionKindSchema>;

const idSchema = z.string().min(1).max(64);
const isoDateTimeSchema = z.string().datetime();
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const countSchema = z.number().int().min(0);

/** `POST /sessions/:id/minutes`: sin cuerpo ni parámetros de consulta (RF-042). */
export const generateMinutesBodySchema = z.object({}).strict();
export type GenerateMinutesBody = z.infer<typeof generateMinutesBodySchema>;

/** `GET /sessions/:id/minutes`: la consulta no admite parámetros. */
export const minutesQuerySchema = z.object({}).strict();
export type MinutesQuery = z.infer<typeof minutesQuerySchema>;

export const minutesGeneralSchema = z
  .object({
    sessionDate: isoDateSchema,
    startTime: z.string().min(1).max(10),
    modality: z.enum(['VIRTUAL', 'IN_PERSON', 'HYBRID']),
    meetingUrl: z.string().nullable(),
    recordingUrl: z.string().nullable(),
    convenedBy: z.string(),
  })
  .strict();

export const minutesAgendaPointSchema = z
  .object({ number: z.number().int().min(1), item: z.string().min(1) })
  .strict();

export const minutesAttendeeSchema = z
  .object({ number: z.number().int().min(1), name: z.string().min(1), role: z.string().nullable() })
  .strict();

export const minutesSurveyResultsSchema = z
  .object({
    surveyId: idSchema,
    surveyTitle: z.string(),
    totalRespondents: countSchema,
    items: z.array(surveyResultItemSchema),
  })
  .strict();

/** Contenido prellenado del acta (secciones I a IV del Anexo 2), guardado como snapshot. */
export const minutesContentSchema = z
  .object({
    schemaVersion: z.literal(1),
    general: minutesGeneralSchema,
    agenda: z.array(minutesAgendaPointSchema),
    attendees: z.array(minutesAttendeeSchema),
    results: z.array(minutesSurveyResultsSchema),
  })
  .strict();
export type MinutesContentDto = z.infer<typeof minutesContentSchema>;

export const minutesContributionDtoSchema = z
  .object({
    id: idSchema,
    kind: minutesContributionKindSchema,
    code: z.string().nullable(),
    heading: z.string().min(1),
    text: z.string(),
    order: z.number().int().min(1),
  })
  .strict();
export type MinutesContributionDto = z.infer<typeof minutesContributionDtoSchema>;

export const minutesTemplateVersionSchema = z
  .object({
    id: idSchema,
    number: z.number().int().min(1),
    templateCode: z.string().min(1),
    templateName: z.string().min(1),
  })
  .strict();
export type MinutesTemplateVersionDto = z.infer<typeof minutesTemplateVersionSchema>;

export const minutesDtoSchema = z
  .object({
    id: idSchema,
    sessionId: idSchema,
    number: z.string().min(1),
    year: z.number().int().min(1900).max(2200),
    sequence: z.number().int().min(1),
    status: minutesStatusSchema,
    templateVersion: minutesTemplateVersionSchema,
    correctedMinutesId: idSchema.nullable(),
    content: minutesContentSchema,
    contributions: z.array(minutesContributionDtoSchema),
    createdById: z.string().min(1),
    createdAt: isoDateTimeSchema,
  })
  .strict();
export type MinutesDto = z.infer<typeof minutesDtoSchema>;
