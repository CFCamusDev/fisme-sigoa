import { AppError } from '../../../../shared/errors/app-error.js';

export class TeacherNotAssignableError extends AppError {
  constructor() {
    super('El usuario seleccionado no es un docente activo.', 'VALIDATION_ERROR', 422);
  }
}
