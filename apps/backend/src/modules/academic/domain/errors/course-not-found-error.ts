import { NotFoundError } from '../../../../shared/errors/app-error.js';

export class CourseNotFoundError extends NotFoundError {
  constructor(courseId: string) {
    super(`No se encontró el curso con ID «${courseId}».`);
  }
}
