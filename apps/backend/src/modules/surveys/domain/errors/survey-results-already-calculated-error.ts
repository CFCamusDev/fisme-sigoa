import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SurveyResultsAlreadyCalculatedError extends ConflictError {
  constructor() {
    super('Los resultados de esta encuesta ya fueron calculados y no pueden reemplazarse.');
  }
}
