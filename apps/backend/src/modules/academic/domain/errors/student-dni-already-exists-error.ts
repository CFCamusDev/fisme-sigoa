import { ConflictError } from '../../../../shared/errors/app-error.js';

export class StudentDniAlreadyExistsError extends ConflictError {
  constructor() {
    super('Ya existe un estudiante registrado con el DNI ingresado.');
  }
}
