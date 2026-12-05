import { ConflictError } from '../../../../shared/errors/app-error.js';

export class MinutesTemplateNotPublishedError extends ConflictError {
  constructor() {
    super(
      'No hay una versión publicada de la plantilla del acta: publícala antes de generar el acta.',
    );
  }
}
