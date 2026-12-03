import { ConflictError } from '../../../../shared/errors/app-error.js';

export class MinutesProgramMismatchError extends ConflictError {
  constructor() {
    super(
      'Los procesos de la sesión pertenecen a programas distintos: no se puede generar el acta.',
    );
  }
}
