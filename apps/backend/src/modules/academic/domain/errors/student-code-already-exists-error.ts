import { ConflictError } from '../../../../shared/errors/app-error.js';

export class StudentCodeAlreadyExistsError extends ConflictError {
  constructor(code: string) {
    super(`Ya existe un estudiante registrado con el código ${code}.`);
  }
}
