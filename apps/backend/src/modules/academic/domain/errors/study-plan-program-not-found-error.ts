import { ConflictError } from '../../../../shared/errors/app-error.js';

export class StudyPlanProgramNotFoundError extends ConflictError {
  constructor() {
    super('No se encontró un programa académico registrado para asociar el plan de estudios.');
  }
}
