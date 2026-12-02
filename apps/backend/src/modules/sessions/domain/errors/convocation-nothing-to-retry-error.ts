import { ConflictError } from '../../../../shared/errors/app-error.js';

export class ConvocationNothingToRetryError extends ConflictError {
  constructor() {
    super('No hay envíos fallidos ni pendientes que reintentar.');
  }
}
