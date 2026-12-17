import { ConflictError } from '../../../../shared/errors/app-error.js';

export class MinutesSignedFileNotAvailableError extends ConflictError {
  constructor() {
    super('Esta acta todavía no tiene un PDF firmado.');
  }
}
