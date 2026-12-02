import {
  SURVEY_QUESTION_TEXT_MAX_LENGTH,
  type PublicSurveyAnswerInput,
  type PublicSurveyQuestion,
} from '@sigoa/shared';
import { ValidationError } from '../../../../shared/errors/app-error.js';
import type { PublicSurveyContent } from '../ports/public-survey-reader.js';

export interface ValidatedResponseItem {
  readonly questionId: string;
  readonly scaleLevelId: string | null;
  readonly value: number | null;
  readonly openText: string | null;
}

const NON_ANSWERABLE_QUESTION_TYPES = new Set([
  'RESPONDENT_NAME',
  'RESPONDENT_DNI',
  'RESPONDENT_POSITION',
  'DECLARATION',
]);

/**
 * Validates public survey answers against the survey's questions and scales (D11),
 * returning normalized items with the snapshot scale level value.
 */
export function validateSurveyAnswers(input: {
  readonly declarationAccepted: boolean;
  readonly content: PublicSurveyContent;
  readonly answers: readonly PublicSurveyAnswerInput[];
}): ValidatedResponseItem[] {
  if (!input.declarationAccepted) {
    throw new ValidationError('Debes aceptar la declaración para enviar tu respuesta', [
      {
        path: 'declarationAccepted',
        message: 'Debes aceptar la declaración para enviar tu respuesta',
      },
    ]);
  }

  const questionMap = new Map<string, PublicSurveyQuestion>();
  for (const section of input.content.sections) {
    for (const question of section.questions) {
      if (!NON_ANSWERABLE_QUESTION_TYPES.has(question.type)) {
        questionMap.set(question.id, question);
      }
    }
  }

  const seenQuestionIds = new Set<string>();
  const answerMap = new Map<string, PublicSurveyAnswerInput>();

  for (const answer of input.answers) {
    if (seenQuestionIds.has(answer.questionId)) {
      throw new ValidationError('No puedes enviar respuestas repetidas para la misma pregunta', [
        { path: 'answers', message: `Pregunta repetida: ${answer.questionId}` },
      ]);
    }
    seenQuestionIds.add(answer.questionId);

    if (!questionMap.has(answer.questionId)) {
      throw new ValidationError('La respuesta contiene una pregunta inválida para esta encuesta', [
        { path: 'answers', message: `Pregunta desconocida o no respondible: ${answer.questionId}` },
      ]);
    }
    answerMap.set(answer.questionId, answer);
  }

  const items: ValidatedResponseItem[] = [];

  for (const question of questionMap.values()) {
    const answer = answerMap.get(question.id);

    if (question.type === 'OPEN') {
      if (answer?.scaleLevelId !== undefined) {
        throw new ValidationError('Una pregunta abierta no admite nivel de escala', [
          { path: 'answers', message: `Pregunta ${question.id} no usa escala` },
        ]);
      }

      const trimmedText = answer?.text?.trim() ?? '';
      if (trimmedText.length > SURVEY_QUESTION_TEXT_MAX_LENGTH) {
        throw new ValidationError(
          `La respuesta abierta no puede superar ${SURVEY_QUESTION_TEXT_MAX_LENGTH} caracteres`,
          [
            {
              path: 'answers',
              message: `La respuesta abierta supera ${SURVEY_QUESTION_TEXT_MAX_LENGTH} caracteres`,
            },
          ],
        );
      }

      if (question.required && trimmedText.length === 0) {
        throw new ValidationError('Debes responder todas las preguntas obligatorias', [
          { path: 'answers', message: `Falta responder la pregunta obligatoria ${question.id}` },
        ]);
      }

      if (trimmedText.length > 0) {
        items.push({
          questionId: question.id,
          scaleLevelId: null,
          value: null,
          openText: trimmedText,
        });
      }
      continue;
    }

    // OE or AG question with scale
    if (answer?.text !== undefined && answer.text.trim().length > 0) {
      throw new ValidationError('Las preguntas de evaluación solo admiten un nivel de escala', [
        { path: 'answers', message: `Pregunta ${question.id} no admite texto abierto` },
      ]);
    }

    const scaleLevelId = answer?.scaleLevelId?.trim();
    if (!scaleLevelId) {
      if (question.required) {
        throw new ValidationError('Debes responder todas las preguntas obligatorias', [
          { path: 'answers', message: `Falta responder la pregunta obligatoria ${question.id}` },
        ]);
      }
      continue;
    }

    const matchingLevel = question.scale?.levels.find((level) => level.id === scaleLevelId);
    if (!matchingLevel) {
      throw new ValidationError('El nivel seleccionado no pertenece a la escala de la pregunta', [
        { path: 'answers', message: `Nivel de escala inválido para ${question.id}` },
      ]);
    }

    items.push({
      questionId: question.id,
      scaleLevelId: matchingLevel.id,
      value: matchingLevel.value,
      openText: null,
    });
  }

  return items;
}
