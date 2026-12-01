import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SurveyLimitReachedError extends ConflictError {
  constructor(limit: number) {
    super(`La sesión alcanzó el límite máximo de ${limit} encuestas.`);
  }
}
