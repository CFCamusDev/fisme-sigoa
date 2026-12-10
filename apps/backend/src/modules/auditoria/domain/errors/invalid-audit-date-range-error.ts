import { ValidationError } from '../../../../shared/errors/app-error.js';

export class InvalidAuditDateRangeError extends ValidationError {
  constructor() {
    super('La fecha inicial no puede ser posterior a la fecha final.', [
      { path: 'query.from', message: 'La fecha inicial no puede ser posterior a la final' },
    ]);
  }
}
