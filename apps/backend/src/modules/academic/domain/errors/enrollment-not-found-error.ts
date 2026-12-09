import { NotFoundError } from '../../../../shared/errors/app-error.js';

export class EnrollmentNotFoundError extends NotFoundError {
  constructor(enrollmentId: string) {
    super(`No se encontró la matrícula con ID «${enrollmentId}».`);
  }
}
