import { ConflictError } from '../../../../shared/errors/app-error.js';

export class MinutesNotInReviewError extends ConflictError {
  constructor(action: 'devolver a Borrador' | 'firmar' = 'devolver a Borrador') {
    super(`Solo se puede ${action} un acta En revisión.`);
  }
}
