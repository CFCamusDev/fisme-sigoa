import { ConflictError } from '../../../../shared/errors/app-error.js';

export class MinutesCorrectionInProgressError extends ConflictError {
  constructor() {
    super('El acta ya tiene un acta de corrección en curso.');
  }
}
