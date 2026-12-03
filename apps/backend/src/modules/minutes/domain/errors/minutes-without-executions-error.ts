import { ConflictError } from '../../../../shared/errors/app-error.js';

export class MinutesWithoutExecutionsError extends ConflictError {
  constructor() {
    super('La sesión no tiene procesos vinculados: no se puede determinar el programa del acta.');
  }
}
