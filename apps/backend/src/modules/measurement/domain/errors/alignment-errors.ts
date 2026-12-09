import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../../shared/errors/app-error.js';

export class AlignmentMatrixNotFoundError extends NotFoundError {
  constructor(identifier: string) {
    super(`No se encontró la matriz de alineamiento (${identifier}).`);
  }
}

export class AlignmentStudyPlanNotFoundError extends NotFoundError {
  constructor(studyPlanId: string) {
    super(`No se encontró el plan de estudios con ID «${studyPlanId}».`);
  }
}

export class StudyPlanNotCurrentError extends ConflictError {
  constructor(studyPlanId: string) {
    super(
      `El plan de estudios «${studyPlanId}» es histórico y no permite modificar la matriz de alineamiento.`,
    );
  }
}

export class CurrentCatalogVersionNotFoundError extends ConflictError {
  constructor(programId: string) {
    super(`No hay una versión de catálogo vigente aprobada para el programa «${programId}».`);
  }
}

export class InvalidMarkScaleError extends ValidationError {
  constructor(message: string) {
    super(message);
  }
}

export class MarkNotInScaleError extends ValidationError {
  constructor(mark: string) {
    super(`La marca «${mark}» no pertenece a la escala configurada en la matriz.`);
  }
}

export class MarkScaleInUseError extends ConflictError {
  constructor(mark: string) {
    super(
      `No se puede eliminar la marca «${mark}» de la escala porque está asignada en al menos una celda de la matriz.`,
    );
  }
}

export class CourseNotInStudyPlanError extends ValidationError {
  constructor(courseId: string) {
    super(`El curso «${courseId}» no pertenece al plan de estudios de la matriz.`);
  }
}

export class AttributeNotInCatalogVersionError extends ValidationError {
  constructor(attributeId: string) {
    super(`El atributo del graduado «${attributeId}» no pertenece a la versión de catálogo.`);
  }
}

export class DuplicateAlignmentCellError extends ValidationError {
  constructor(courseId: string, attributeId: string) {
    super(
      `La celda del curso «${courseId}» y atributo «${attributeId}» está repetida en la solicitud.`,
    );
  }
}

export class TooManyAlignmentChangesError extends ValidationError {
  constructor(count: number, max: number) {
    super(
      count === 0
        ? 'Debes enviar al menos un cambio para actualizar la matriz.'
        : `No se pueden enviar más de ${max} cambios por solicitud (se recibieron ${count}).`,
    );
  }
}

export class AlignmentTemplateNotPublishedError extends ConflictError {
  constructor() {
    super('No existe una versión publicada de la plantilla FO-08 para exportar la matriz.');
  }
}
