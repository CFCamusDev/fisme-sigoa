import { ConflictError } from '../../../../shared/errors/app-error.js';

export class MinutesNotInReviewError extends ConflictError {
  constructor() {
    super('Solo se puede devolver a Borrador un acta En revisión.');
  }
}
