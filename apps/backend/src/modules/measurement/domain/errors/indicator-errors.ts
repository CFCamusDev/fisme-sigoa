import { ConflictError, ValidationError } from '../../../../shared/errors/app-error.js';

export class InvalidIndicatorMappingError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}

export class IndicatorAttributeNotAllowedError extends ConflictError {
  constructor(attributeId: string) {
    super(
      `El atributo del graduado «${attributeId}» no corresponde a una medición directa del curso en el Plan Assessment.`,
    );
  }
}

export class IndicatorAlreadyMappedError extends ConflictError {
  constructor(
    reason = 'No se pudo guardar el mapeo porque uno de los criterios o códigos ya fue asignado concurrentemente.',
  ) {
    super(reason);
  }
}
