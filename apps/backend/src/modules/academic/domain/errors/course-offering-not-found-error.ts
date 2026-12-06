import { NotFoundError } from '../../../../shared/errors/app-error.js';

export class CourseOfferingNotFoundError extends NotFoundError {
  constructor(courseOfferingId: string) {
    super(`No se encontró el curso del semestre con ID «${courseOfferingId}».`);
  }
}
