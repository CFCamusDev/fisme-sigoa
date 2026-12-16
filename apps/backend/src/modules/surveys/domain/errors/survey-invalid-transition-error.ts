import { statusLabelEs } from '@sigoa/shared';
import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SurveyInvalidTransitionError extends ConflictError {
  constructor(from: string, to: string) {
    const toLabel = statusLabelEs(to);
    super(
      from === to
        ? `No se puede cambiar el estado de la encuesta porque ya está ${toLabel}.`
        : `No se puede cambiar la encuesta de ${statusLabelEs(from)} a ${toLabel}.`,
    );
  }
}
