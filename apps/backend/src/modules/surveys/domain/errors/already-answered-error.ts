import { ConflictError } from '../../../../shared/errors/app-error.js';

/**
 * Raised when the person has already submitted a response for the survey
 * through any channel (invitation or session link).
 */
export class AlreadyAnsweredError extends ConflictError {
  constructor() {
    super('Ya registramos tu respuesta');
  }
}
