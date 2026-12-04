import { AppError } from '../../../../shared/errors/app-error.js';

export class MinutesEvidenceUnavailableError extends AppError {
  constructor() {
    super(
      'No se pudo recuperar las imágenes de la evidencia desde el almacenamiento. Intenta nuevamente en unos momentos.',
      'INTERNAL_ERROR',
      503,
    );
  }
}
