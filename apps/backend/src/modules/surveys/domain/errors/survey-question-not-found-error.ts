import { NotFoundError } from '../../../../shared/errors/app-error.js';

export class SurveyQuestionNotFoundError extends NotFoundError {
  constructor(questionId: string) {
    super(`No se encontró la pregunta con ID «${questionId}»`);
  }
}
