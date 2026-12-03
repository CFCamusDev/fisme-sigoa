import { ConflictError } from '../../../../shared/errors/app-error.js';

export class MinutesNotEditableError extends ConflictError {
  constructor() {
    super('Solo se puede editar un acta en Borrador.');
  }
}
