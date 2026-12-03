import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SessionEvidenceLimitReachedError extends ConflictError {
  constructor(limit: number) {
    super(`La sesión ya tiene el máximo de ${limit} evidencias.`);
  }
}
