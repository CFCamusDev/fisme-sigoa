import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SessionNotConvokedError extends ConflictError {
  constructor() {
    super('La sesión aún no fue convocada; convócala primero.');
  }
}
