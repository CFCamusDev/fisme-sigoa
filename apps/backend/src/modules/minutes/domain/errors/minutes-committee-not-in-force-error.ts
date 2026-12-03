import { ConflictError } from '../../../../shared/errors/app-error.js';

export class MinutesCommitteeNotInForceError extends ConflictError {
  constructor() {
    super('No hay un Comité de Calidad vigente en la fecha de la sesión.');
  }
}
