import { NotFoundError } from '../../../../shared/errors/app-error.js';

export class SurveyNotFoundError extends NotFoundError {
  constructor(surveyId: string) {
    super(`No se encontró la encuesta con ID «${surveyId}»`);
  }
}
