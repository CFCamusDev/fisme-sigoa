import { statusLabelEs } from '@sigoa/shared';
import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SurveyResultsNotAvailableError extends ConflictError {
  constructor(status: string) {
    super(
      `La encuesta aún no está publicada; no hay resultados que mostrar (estado actual: ${statusLabelEs(status)}).`,
    );
  }
}
