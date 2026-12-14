import { AppError } from '../../../../shared/errors/app-error.js';

export class MinutesSignedFileUnavailableError extends AppError {
  constructor() {
    super(
      'No se pudo recuperar el archivo del acta firmada desde el almacenamiento. Intenta nuevamente en unos momentos.',
      'INTERNAL_ERROR',
      503,
    );
  }
}
