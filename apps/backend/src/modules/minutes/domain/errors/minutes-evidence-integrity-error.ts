import { AppError } from '../../../../shared/errors/app-error.js';

export class MinutesEvidenceIntegrityError extends AppError {
  constructor() {
    super(
      'Una de las evidencias fotográficas no superó la verificación de integridad.',
      'INTERNAL_ERROR',
      502,
    );
  }
}
