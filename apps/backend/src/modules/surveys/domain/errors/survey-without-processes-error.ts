import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SurveyWithoutProcessesError extends ConflictError {
  constructor() {
    super('La sesión no tiene procesos con encuesta disponibles para generar.');
  }
}
