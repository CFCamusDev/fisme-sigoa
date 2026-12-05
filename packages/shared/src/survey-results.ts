import { z } from 'zod';
import { surveyStatusSchema } from './surveys.js';

const countSchema = z.number().int().min(0);
const percentageSchema = z.number().min(0).max(100);

export const surveyResultLevelSchema = z
  .object({
    scaleLevelId: z.string().min(1),
    label: z.string().min(1),
    value: z.number().int(),
    count: countSchema,
    percentage: percentageSchema,
  })
  .strict();

export type SurveyResultLevel = z.infer<typeof surveyResultLevelSchema>;

export const surveyResultItemKindSchema = z.enum(['OE', 'AG']);

export const surveyResultItemSchema = z
  .object({
    questionId: z.string().min(1),
    sectionId: z.string().min(1),
    sectionTitle: z.string(),
    kind: surveyResultItemKindSchema,
    // The OE/AG foreign key of a question is optional in the database.
    code: z.string().nullable(),
    statement: z.string(),
    answered: countSchema,
    unanswered: countSchema,
    hasResponses: z.boolean(),
    levels: z.array(surveyResultLevelSchema),
  })
  .strict();

export type SurveyResultItem = z.infer<typeof surveyResultItemSchema>;

export const surveyResultOpenAnswersSchema = z
  .object({
    questionId: z.string().min(1),
    sectionTitle: z.string(),
    questionText: z.string(),
    answers: z.array(z.string()),
  })
  .strict();

export type SurveyResultOpenAnswers = z.infer<typeof surveyResultOpenAnswersSchema>;

export const surveyResultParametersSnapshotSchema = z
  .object({
    minParticipation: countSchema,
    answered: countSchema,
  })
  .strict();

export type SurveyResultParametersSnapshot = z.infer<typeof surveyResultParametersSnapshotSchema>;

/** Calculated content of a survey result (what is stored as the snapshot payload). */
export const surveyResultPayloadSchema = z
  .object({
    items: z.array(surveyResultItemSchema),
    openAnswers: z.array(surveyResultOpenAnswersSchema),
  })
  .strict();

export type SurveyResultPayload = z.infer<typeof surveyResultPayloadSchema>;

export const surveyResultsResponseSchema = z
  .object({
    surveyId: z.string().min(1),
    surveyStatus: surveyStatusSchema,
    isFinal: z.boolean(),
    calculatedAt: z.string().datetime(),
    totalRespondents: countSchema,
    minRequired: countSchema,
    minimumReached: z.boolean(),
    parametersSnapshot: surveyResultParametersSnapshotSchema,
    items: z.array(surveyResultItemSchema),
    openAnswers: z.array(surveyResultOpenAnswersSchema),
  })
  .strict();

export type SurveyResultsResponse = z.infer<typeof surveyResultsResponseSchema>;

export const surveyResultsQuerySchema = z.object({}).strict();

export type SurveyResultsQuery = z.infer<typeof surveyResultsQuerySchema>;
