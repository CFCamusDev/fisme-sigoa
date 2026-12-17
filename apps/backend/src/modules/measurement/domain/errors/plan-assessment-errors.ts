import { statusLabelEs } from '@sigoa/shared';
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../../shared/errors/app-error.js';

export class PlanAssessmentNotFoundError extends NotFoundError {
  constructor(identifier: string) {
    super(`No se encontró el Plan Assessment (${identifier}).`);
  }
}

export class PlanAssessmentExecutionNotFoundError extends NotFoundError {
  constructor(executionId: string) {
    super(`No se encontró la ejecución de proceso con ID «${executionId}».`);
  }
}

export class PlanAssessmentExecutionTypeError extends ConflictError {
  constructor(executionId: string, reason: string) {
    super(`La ejecución «${executionId}» no puede tener Plan Assessment: ${reason}`);
  }
}

export class PlanAssessmentExecutionFrozenError extends ConflictError {
  constructor(executionId: string, status: string) {
    super(
      `La ejecución «${executionId}» está en estado ${statusLabelEs(status)} y no permite modificar el Plan Assessment.`,
    );
  }
}

export class PlanAssessmentNotEditableError extends ConflictError {
  constructor(status: string) {
    super(
      `El Plan Assessment está en estado ${statusLabelEs(status)} y solo puede editarse mientras está en borrador.`,
    );
  }
}

export class PlanAssessmentAlreadyApprovedError extends ConflictError {
  constructor(status: string) {
    super(`El Plan Assessment ya no está en borrador (estado actual: ${statusLabelEs(status)}).`);
  }
}

export interface PlanAssessmentReadinessDetail {
  path: string;
  message: string;
}

export class PlanAssessmentNotReadyError extends ConflictError {
  constructor(details: PlanAssessmentReadinessDetail[]) {
    super(
      'El Plan Assessment no cumple los requisitos para aprobarse; revisa los atributos pendientes.',
      details,
    );
  }
}

export class DuplicateMeasurementTypeError extends ValidationError {
  constructor(measurementType: string) {
    super(
      `El tipo de medición «${measurementType}» está repetido para el mismo atributo del graduado.`,
    );
  }
}

export class TooManyPlanAssessmentItemsError extends ValidationError {
  constructor(count: number, max: number) {
    super(
      `Un atributo admite como máximo ${max} filas (directa e indirecta); se enviaron ${count}.`,
    );
  }
}

export class IndirectItemCoursesError extends ValidationError {
  constructor() {
    super('La medición indirecta usa encuesta y no debe incluir cursos.');
  }
}

export class DirectItemCoursesError extends ValidationError {
  constructor(count: number, min: number, max: number) {
    super(
      count < min
        ? `La medición directa requiere al menos ${min} curso alineado al atributo.`
        : `La medición directa admite como máximo ${max} cursos por atributo (se enviaron ${count}).`,
    );
  }
}

export class AttributeNotInPlanCatalogError extends ValidationError {
  constructor(attributeId: string) {
    super(
      `El atributo del graduado «${attributeId}» no pertenece a la versión de catálogo del Plan Assessment.`,
    );
  }
}

export class CourseNotAlignedError extends ValidationError {
  constructor(courseId: string, attributeId: string) {
    super(
      `El curso «${courseId}» no está alineado al atributo «${attributeId}» en la matriz vigente; marca primero el curso en la matriz de alineamiento.`,
    );
  }
}

export class InvalidPlanAssessmentPercentError extends ValidationError {
  constructor(field: string, value: number, min: number, max: number) {
    super(`El campo «${field}» debe ser un entero entre ${min} y ${max} (se recibió ${value}).`);
  }
}

export class InvalidPlanAssessmentTextError extends ValidationError {
  constructor(field: string, maxLength: number) {
    super(`El campo «${field}» es obligatorio y no puede superar los ${maxLength} caracteres.`);
  }
}
