import { ConflictError } from '../../../../shared/errors/app-error.js';

export class ConvocationInProgressError extends ConflictError {
  constructor() {
    super('Hay un envío de convocatoria en curso; espera a que termine e inténtalo de nuevo.');
  }
}
