import { AppError } from '../../../../shared/errors/app-error.js';

export class MinutesSignedFileIntegrityError extends AppError {
  constructor() {
    super(
      'El archivo del acta firmada no superó la verificación de integridad.',
      'INTERNAL_ERROR',
      502,
    );
  }
}
