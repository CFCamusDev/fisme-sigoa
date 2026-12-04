import { ConflictError } from '../../../../shared/errors/app-error.js';

export class DuplicateRepresentativeDniError extends ConflictError {
  constructor(message = 'Este DNI ya está registrado para otro miembro de la lista.') {
    super(message, [
      {
        path: 'representativeDni',
        message,
      },
    ]);
  }
}
