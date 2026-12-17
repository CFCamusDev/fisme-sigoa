import { statusLabelEs } from '@sigoa/shared';
import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SurveyNotEditableError extends ConflictError {
  constructor(status: string) {
    super(`La encuesta está en estado ${statusLabelEs(status)} y no admite modificaciones.`);
  }
}
