import { SURVEY_QUESTION_TEXT_MAX_LENGTH } from '@sigoa/shared';
import type { SurveyQuestion, SurveyQuestionType } from '../entities/survey-question.js';
import { InvalidSurveyDataError } from '../errors/invalid-survey-data-error.js';
import { SurveyScaleNotFoundError } from '../errors/survey-scale-not-found-error.js';
import type { UpdateSurveyQuestionChanges } from '../ports/survey-question-repository.js';

const MANDATORY_TYPES = new Set<SurveyQuestionType>([
  'RESPONDENT_NAME',
  'RESPONDENT_DNI',
  'RESPONDENT_POSITION',
  'DECLARATION',
]);

export interface QuestionSnapshot {
  readonly text: string;
  readonly scaleId: string | null;
  readonly required: boolean;
}

export interface AppliedQuestionChanges {
  readonly hasChanges: boolean;
  readonly changes: UpdateSurveyQuestionChanges;
  readonly before: QuestionSnapshot;
  readonly after: QuestionSnapshot;
}

export function applyQuestionChanges(
  question: SurveyQuestion,
  input: {
    readonly text?: string;
    readonly scaleId?: string | null;
    readonly required?: boolean;
  },
  scaleExists: boolean,
): AppliedQuestionChanges {
  let nextText = question.text;
  let nextScaleId = question.scaleId;
  let nextRequired = question.required;
  const changes: { text?: string; scaleId?: string | null; required?: boolean } = {};

  if (input.text !== undefined) {
    const trimmed = input.text.trim();
    if (trimmed.length === 0 || trimmed.length > SURVEY_QUESTION_TEXT_MAX_LENGTH) {
      throw new InvalidSurveyDataError(
        `El texto de la pregunta debe tener entre 1 y ${SURVEY_QUESTION_TEXT_MAX_LENGTH} caracteres.`,
      );
    }
    if (trimmed !== question.text) {
      nextText = trimmed;
      changes.text = trimmed;
    }
  }

  if (input.scaleId !== undefined) {
    if (input.scaleId !== null) {
      if (question.type !== 'OE' && question.type !== 'AG') {
        throw new InvalidSurveyDataError(
          'Solo las preguntas de objetivos educacionales o atributos del graduado pueden tener escala.',
        );
      }
      if (!scaleExists) {
        throw new SurveyScaleNotFoundError(input.scaleId);
      }
    }
    if (input.scaleId !== question.scaleId) {
      nextScaleId = input.scaleId;
      changes.scaleId = input.scaleId;
    }
  }

  if (input.required !== undefined) {
    if (input.required === false && MANDATORY_TYPES.has(question.type)) {
      throw new InvalidSurveyDataError(
        'Los datos del encuestado y la declaración de participación son obligatorios.',
      );
    }
    if (input.required !== question.required) {
      nextRequired = input.required;
      changes.required = input.required;
    }
  }

  const hasChanges =
    changes.text !== undefined || changes.scaleId !== undefined || changes.required !== undefined;

  return {
    hasChanges,
    changes,
    before: {
      text: question.text,
      scaleId: question.scaleId,
      required: question.required,
    },
    after: {
      text: nextText,
      scaleId: nextScaleId,
      required: nextRequired,
    },
  };
}
