import { ValidationError } from '../../../../shared/errors/app-error.js';

export class InvalidAchievementWeightsError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}

export class InvalidAchievementInputError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}
