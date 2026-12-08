import { ValidationError } from '../../../../shared/errors/app-error.js';

export class InvalidMeasurementScoringError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}
