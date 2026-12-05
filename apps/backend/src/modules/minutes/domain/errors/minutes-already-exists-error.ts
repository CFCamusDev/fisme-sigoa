import { ConflictError } from '../../../../shared/errors/app-error.js';

export class MinutesAlreadyExistsError extends ConflictError {
  constructor(sessionId: string) {
    super(`La sesión «${sessionId}» ya tiene un acta vigente.`);
  }
}
