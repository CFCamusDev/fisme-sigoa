import { ConflictError } from '../../../../shared/errors/app-error.js';

export class ConvocationSessionInPastError extends ConflictError {
  constructor() {
    super('La fecha y la hora de la sesión ya pasaron; no se puede convocar.');
  }
}
