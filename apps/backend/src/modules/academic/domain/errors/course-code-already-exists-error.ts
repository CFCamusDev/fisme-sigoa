import { ConflictError } from '../../../../shared/errors/app-error.js';

export class CourseCodeAlreadyExistsError extends ConflictError {
  constructor(code: string) {
    super(`Ya existe un curso registrado con el código ${code} en este plan de estudios.`);
  }
}
