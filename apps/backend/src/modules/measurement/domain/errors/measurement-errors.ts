import { ValidationError } from '../../../../shared/errors/app-error.js';

export class InvalidMeasurementScoringError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}

export class InvalidNotEvaluatedReasonError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}
