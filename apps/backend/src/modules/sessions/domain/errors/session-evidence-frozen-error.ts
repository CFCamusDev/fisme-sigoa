import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SessionEvidenceFrozenError extends ConflictError {
  constructor() {
    super('La evidencia forma parte de un acta en revisión o firmada');
  }
}
