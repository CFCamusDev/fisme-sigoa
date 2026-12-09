import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../../shared/errors/app-error.js';

export class InvalidImprovementActionError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}

export class ImprovementSourceNotFoundError extends NotFoundError {
  constructor() {
    super('No se encontró el resultado o el acta de origen de la acción de mejora.');
  }
}

export class ImprovementAttributeNotFoundError extends NotFoundError {
  constructor() {
    super('Alguno de los Atributos del Graduado indicados no existe o no está vigente.');
  }
}

export class ImprovementObjectiveNotFoundError extends NotFoundError {
  constructor() {
    super('Alguno de los Objetivos Educacionales indicados no existe o no está vigente.');
  }
}

export class ImprovementResponsibleNotFoundError extends NotFoundError {
  constructor() {
    super('El responsable indicado no es un miembro activo del Comité de Calidad.');
  }
}

export class ImprovementProgramNotFoundError extends ConflictError {
  constructor() {
    super('No se pudo determinar el programa de la acción de mejora.');
  }
}
