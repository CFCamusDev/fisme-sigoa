import { ValidationError } from '../../../../shared/errors/app-error.js';

export class InvalidSessionEvidenceError extends ValidationError {
  constructor(message: string) {
    super(message);
  }
}
