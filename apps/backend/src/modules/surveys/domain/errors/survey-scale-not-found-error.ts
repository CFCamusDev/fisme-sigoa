import { NotFoundError } from '../../../../shared/errors/app-error.js';

export class SurveyScaleNotFoundError extends NotFoundError {
  constructor(scaleId: string) {
    super(`No se encontró la escala de respuesta con ID «${scaleId}»`);
  }
}
