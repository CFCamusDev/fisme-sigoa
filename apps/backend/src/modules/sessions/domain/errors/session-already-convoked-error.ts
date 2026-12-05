import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SessionAlreadyConvokedError extends ConflictError {
  constructor() {
    super('La sesión ya fue convocada; usa «Enviar actualización» o «Reintentar fallidas».');
  }
}
