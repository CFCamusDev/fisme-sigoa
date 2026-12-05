import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SessionUnchangedSinceConvocationError extends ConflictError {
  constructor() {
    super('La sesión no cambió desde la última convocatoria; no hay nada que actualizar.');
  }
}
