import {
  SURVEY_QUESTION_TEXT_MAX_LENGTH,
  publicRespondentInputSchema,
  submitInvitationResponseRequestSchema,
  submitSessionResponseRequestSchema,
  type PublicSurveyAnswerInput,
  type PublicSurveyDto,
  type PublicSurveyQuestion,
  type SubmitInvitationResponseRequest,
  type SubmitSessionResponseRequest,
} from '@sigoa/shared';
import { z } from 'zod';

export interface PublicSurveyFormValues {
  declarationAccepted: boolean;
  respondent?:
    | {
        fullName: string;
        dni: string;
        position: string;
      }
    | undefined;
  answers: Record<string, string>;
}

const NON_ANSWERABLE_TYPES = new Set([
  'RESPONDENT_NAME',
  'RESPONDENT_DNI',
  'RESPONDENT_POSITION',
  'DECLARATION',
]);

export function getAnswerableQuestions(survey: PublicSurveyDto): PublicSurveyQuestion[] {
  return survey.sections.flatMap((section) =>
    section.questions.filter((q) => !NON_ANSWERABLE_TYPES.has(q.type)),
  );
}

export function buildPublicResponseDefaultValues(survey: PublicSurveyDto): PublicSurveyFormValues {
  const answers: Record<string, string> = {};
  for (const question of getAnswerableQuestions(survey)) {
    answers[question.id] = '';
  }

  return {
    declarationAccepted: false,
    ...(survey.access.requiresRespondentData
      ? { respondent: { fullName: '', dni: '', position: '' } }
      : {}),
    answers,
  };
}

export function buildPublicResponseFormSchema(survey: PublicSurveyDto) {
  const answerable = getAnswerableQuestions(survey);

  return z
    .object({
      declarationAccepted: z.boolean().refine((value) => value === true, {
        message: 'Debes aceptar la declaración para enviar tu respuesta',
      }),
      respondent: survey.access.requiresRespondentData
        ? publicRespondentInputSchema
        : publicRespondentInputSchema.optional(),
      answers: z.record(z.string(), z.string()),
    })
    .superRefine((values, ctx) => {
      for (const question of answerable) {
        const raw = values.answers[question.id] ?? '';
        const trimmed = raw.trim();

        if (question.type === 'OPEN') {
          if (trimmed.length > SURVEY_QUESTION_TEXT_MAX_LENGTH) {
            ctx.addIssue({
              code: 'custom',
              path: ['answers', question.id],
              message: `La respuesta no puede superar ${SURVEY_QUESTION_TEXT_MAX_LENGTH} caracteres`,
            });
          } else if (question.required && trimmed.length === 0) {
            ctx.addIssue({
              code: 'custom',
              path: ['answers', question.id],
              message: 'Esta pregunta es obligatoria',
            });
          }
          continue;
        }

        if (trimmed.length === 0) {
          if (question.required) {
            ctx.addIssue({
              code: 'custom',
              path: ['answers', question.id],
              message: 'Selecciona una opción para continuar',
            });
          }
          continue;
        }

        const validLevelIds = new Set(question.scale?.levels.map((level) => level.id) ?? []);
        if (!validLevelIds.has(trimmed)) {
          ctx.addIssue({
            code: 'custom',
            path: ['answers', question.id],
            message: 'Selecciona una opción válida de la escala',
          });
        }
      }
    });
}

export function toSubmitRequest(
  survey: PublicSurveyDto,
  values: PublicSurveyFormValues,
): SubmitInvitationResponseRequest | SubmitSessionResponseRequest {
  const answers: PublicSurveyAnswerInput[] = [];

  for (const question of getAnswerableQuestions(survey)) {
    const trimmed = (values.answers[question.id] ?? '').trim();
    if (trimmed.length === 0) {
      continue;
    }

    if (question.type === 'OPEN') {
      answers.push({ questionId: question.id, text: trimmed });
    } else {
      answers.push({ questionId: question.id, scaleLevelId: trimmed });
    }
  }

  if (survey.access.requiresRespondentData) {
    return submitSessionResponseRequestSchema.parse({
      declarationAccepted: true,
      respondent: values.respondent,
      answers,
    });
  }

  return submitInvitationResponseRequestSchema.parse({
    declarationAccepted: true,
    answers,
  });
}
