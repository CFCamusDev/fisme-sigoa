import { ValidationError } from '../../../../shared/errors/app-error.js';

export class NothingToImportError extends ValidationError {
  constructor(message = 'No hay filas válidas para importar en el archivo.') {
    super(message);
  }
}
