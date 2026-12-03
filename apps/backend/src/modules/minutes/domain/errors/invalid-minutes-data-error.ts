import { ValidationError } from '../../../../shared/errors/app-error.js';

export class InvalidMinutesDataError extends ValidationError {
  constructor(message: string) {
    super(message);
  }
}
