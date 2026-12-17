import { statusLabelEs } from '@sigoa/shared';
import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SurveyNotPublishedError extends ConflictError {
  constructor(status: string) {
    super(
      `Solo se pueden enviar invitaciones para una encuesta publicada (estado actual: ${statusLabelEs(status)}).`,
    );
  }
}
