import { ConflictError } from '../../../../shared/errors/app-error.js';

export class SurveyCatalogWithoutItemsError extends ConflictError {
  constructor(executionName: string) {
    super(
      `La versión de catálogo de «${executionName}» no tiene elementos para generar preguntas.`,
    );
  }
}
