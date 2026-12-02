import { z } from 'zod';
import { surveyStatusSchema } from './surveys.js';

const countSchema = z.number().int().min(0);

export const surveyParticipationResponseSchema = z
  .object({
    surveyId: z.string().min(1),
    surveyStatus: surveyStatusSchema,
    invited: countSchema,
    answered: countSchema,
    pending: countSchema,
    expired: countSchema,
    minRequired: countSchema,
    remainingToMinimum: countSchema,
    minimumReached: z.boolean(),
    generatedAt: z.string().datetime(),
  })
  .strict();

export type SurveyParticipationResponse = z.infer<typeof surveyParticipationResponseSchema>;

export const surveyParticipationQuerySchema = z.object({}).strict();
