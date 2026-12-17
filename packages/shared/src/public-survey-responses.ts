import { z } from 'zod';
import { stakeholderDniSchema } from './stakeholders.js';
import { minLengthMessage } from './validation-messages.js';
import {
  SURVEY_ID_MAX_LENGTH,
  SURVEY_QUESTION_TEXT_MAX_LENGTH,
  surveyQuestionTypeSchema,
  surveySectionKindSchema,
} from './surveys.js';

export const RESPONSE_CHANNELS = ['INVITATION', 'SESSION_LINK'] as const;
export type ResponseChannelValue = (typeof RESPONSE_CHANNELS)[number];

export const PUBLIC_TOKEN_MIN_LENGTH = 20;
export const PUBLIC_TOKEN_MAX_LENGTH = 128;
export const PUBLIC_TOKEN_PATTERN = /^[A-Za-z0-9_-]+$/;
export const PUBLIC_RESPONSE_MAX_ANSWERS = 150;
export const PUBLIC_RESPONDENT_NAME_MAX_LENGTH = 200;
export const PUBLIC_RESPONDENT_POSITION_MAX_LENGTH = 200;

export const responseChannelSchema = z.enum(RESPONSE_CHANNELS, {
  message: 'El canal de respuesta debe ser INVITATION o SESSION_LINK',
});

export const publicTokenParamSchema = z
  .object({
    token: z
      .string()
      .trim()
      .min(PUBLIC_TOKEN_MIN_LENGTH, minLengthMessage('El token', PUBLIC_TOKEN_MIN_LENGTH))
      .max(
        PUBLIC_TOKEN_MAX_LENGTH,
        `El token no puede superar ${PUBLIC_TOKEN_MAX_LENGTH} caracteres`,
      )
      .regex(PUBLIC_TOKEN_PATTERN, 'El token tiene un formato inválido'),
  })
  .strict();

export type PublicTokenParam = z.infer<typeof publicTokenParamSchema>;

export const publicSurveyScaleLevelSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    value: z.number().int(),
  })
  .strict();

export type PublicSurveyScaleLevel = z.infer<typeof publicSurveyScaleLevelSchema>;

export const publicSurveyScaleSchema = z
  .object({
    levels: z.array(publicSurveyScaleLevelSchema),
  })
  .strict();

export type PublicSurveyScale = z.infer<typeof publicSurveyScaleSchema>;

export const publicSurveyQuestionSchema = z
  .object({
    id: z.string().min(1),
    type: surveyQuestionTypeSchema,
    text: z.string().min(1),
    required: z.boolean(),
    scale: publicSurveyScaleSchema.nullable(),
  })
  .strict();

export type PublicSurveyQuestion = z.infer<typeof publicSurveyQuestionSchema>;

export const publicSurveySectionSchema = z
  .object({
    id: z.string().min(1),
    kind: surveySectionKindSchema,
    title: z.string().min(1),
    questions: z.array(publicSurveyQuestionSchema),
  })
  .strict();

export type PublicSurveySection = z.infer<typeof publicSurveySectionSchema>;

export const publicSurveyAccessSchema = z
  .object({
    via: responseChannelSchema,
    requiresRespondentData: z.boolean(),
    representsInstitution: z.boolean(),
  })
  .strict();

export type PublicSurveyAccess = z.infer<typeof publicSurveyAccessSchema>;

export const publicSurveySchema = z
  .object({
    title: z.string().min(1),
    access: publicSurveyAccessSchema,
    sections: z.array(publicSurveySectionSchema),
  })
  .strict();

export type PublicSurveyDto = z.infer<typeof publicSurveySchema>;

const publicIdentifierSchema = z
  .string()
  .trim()
  .min(1, 'El identificador es obligatorio')
  .max(
    SURVEY_ID_MAX_LENGTH,
    `El identificador no puede superar ${SURVEY_ID_MAX_LENGTH} caracteres`,
  );

export const publicSurveyAnswerInputSchema = z
  .object({
    questionId: publicIdentifierSchema,
    scaleLevelId: publicIdentifierSchema.optional(),
    text: z
      .string()
      .trim()
      .max(
        SURVEY_QUESTION_TEXT_MAX_LENGTH,
        `La respuesta abierta no puede superar ${SURVEY_QUESTION_TEXT_MAX_LENGTH} caracteres`,
      )
      .optional(),
  })
  .strict();

export type PublicSurveyAnswerInput = z.infer<typeof publicSurveyAnswerInputSchema>;

const answersArraySchema = z
  .array(publicSurveyAnswerInputSchema)
  .max(
    PUBLIC_RESPONSE_MAX_ANSWERS,
    `No se pueden enviar más de ${PUBLIC_RESPONSE_MAX_ANSWERS} respuestas`,
  );

const declarationAcceptedSchema = z.literal(true, {
  message: 'Debes aceptar la declaración para enviar tu respuesta',
});

export const submitInvitationResponseRequestSchema = z
  .object({
    declarationAccepted: declarationAcceptedSchema,
    answers: answersArraySchema,
  })
  .strict();

export type SubmitInvitationResponseRequest = z.infer<typeof submitInvitationResponseRequestSchema>;

export const publicRespondentInputSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(1, 'Los nombres y apellidos son obligatorios')
      .max(
        PUBLIC_RESPONDENT_NAME_MAX_LENGTH,
        `El nombre no puede superar ${PUBLIC_RESPONDENT_NAME_MAX_LENGTH} caracteres`,
      ),
    dni: stakeholderDniSchema,
    position: z
      .string()
      .trim()
      .min(1, 'El cargo o condición es obligatorio')
      .max(
        PUBLIC_RESPONDENT_POSITION_MAX_LENGTH,
        `El cargo no puede superar ${PUBLIC_RESPONDENT_POSITION_MAX_LENGTH} caracteres`,
      ),
  })
  .strict();

export type PublicRespondentInput = z.infer<typeof publicRespondentInputSchema>;

export const submitSessionResponseRequestSchema = z
  .object({
    declarationAccepted: declarationAcceptedSchema,
    respondent: publicRespondentInputSchema,
    answers: answersArraySchema,
  })
  .strict();

export type SubmitSessionResponseRequest = z.infer<typeof submitSessionResponseRequestSchema>;

export const submitResponseResultSchema = z
  .object({
    submitted: z.literal(true),
  })
  .strict();

export type SubmitResponseResult = z.infer<typeof submitResponseResultSchema>;
