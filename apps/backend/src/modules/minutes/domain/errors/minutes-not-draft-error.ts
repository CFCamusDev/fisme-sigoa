import { ConflictError } from '../../../../shared/errors/app-error.js';

export class MinutesNotDraftError extends ConflictError {
  constructor() {
    super('Solo se puede enviar a revisión un acta en Borrador.');
  }
}
