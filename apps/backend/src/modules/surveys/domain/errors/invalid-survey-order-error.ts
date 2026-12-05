import { ValidationError } from '../../../../shared/errors/app-error.js';

export class InvalidSurveyOrderError extends ValidationError {
  constructor(message: string) {
    super(message);
  }
}
