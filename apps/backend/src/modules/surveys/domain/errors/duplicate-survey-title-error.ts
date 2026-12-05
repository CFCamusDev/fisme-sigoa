import { ConflictError } from '../../../../shared/errors/app-error.js';

export class DuplicateSurveyTitleError extends ConflictError {
  constructor() {
    super('Ya existe una encuesta con ese título en la sesión');
  }
}
