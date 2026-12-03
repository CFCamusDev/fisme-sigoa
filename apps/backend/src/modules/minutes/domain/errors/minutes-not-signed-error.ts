import { ConflictError } from '../../../../shared/errors/app-error.js';

export class MinutesNotSignedError extends ConflictError {
  constructor(action: 'corregir' | 'anular' = 'corregir') {
    super(`Solo se puede ${action} un acta Firmada.`);
  }
}
