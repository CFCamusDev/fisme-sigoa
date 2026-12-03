import { ConflictError } from '../../../../shared/errors/app-error.js';

export class MinutesExecutionClosedError extends ConflictError {
  constructor() {
    super('No se puede generar el acta: algún proceso de la sesión está cerrado o anulado.');
  }
}
