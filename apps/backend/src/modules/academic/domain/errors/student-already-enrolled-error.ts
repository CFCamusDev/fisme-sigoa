import { ConflictError } from '../../../../shared/errors/app-error.js';

export class StudentAlreadyEnrolledError extends ConflictError {
  constructor() {
    super('El estudiante ya está matriculado en este curso.');
  }
}
