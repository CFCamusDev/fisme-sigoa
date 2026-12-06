import { ConflictError } from '../../../../shared/errors/app-error.js';

export class CourseOfferingAlreadyExistsError extends ConflictError {
  constructor(semesterCode: string, group: string) {
    super(`Ya existe este curso en el semestre «${semesterCode}» con el grupo «${group}».`);
  }
}
