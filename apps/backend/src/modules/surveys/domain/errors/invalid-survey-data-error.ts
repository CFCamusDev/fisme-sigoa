import { ValidationError } from '../../../../shared/errors/app-error.js';

export class InvalidSurveyDataError extends ValidationError {
  constructor(message: string) {
    super(message);
  }
}
