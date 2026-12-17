import { ConflictError } from '../../../../shared/errors/app-error.js';

export class ResolutionPlanNotLinkedError extends ConflictError {
  constructor() {
    super('Vincula primero la resolución a un plan de mejora.');
  }
}
