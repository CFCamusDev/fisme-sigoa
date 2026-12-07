import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../../shared/errors/app-error.js';

export class InstrumentNotFoundError extends NotFoundError {
  constructor(identifier: string) {
    super(`No se encontró el instrumento (${identifier}).`);
  }
}

export class InstrumentAlreadyExistsError extends ConflictError {
  constructor(title: string, version: number) {
    super(`Ya existe un instrumento titulado «${title}» (versión ${version}) para este curso.`);
  }
}

export class InstrumentNotEditableError extends ConflictError {
  constructor(reason: string) {
    super(reason);
  }
}

export class InstrumentCourseOfferingNotFoundError extends NotFoundError {
  constructor(courseOfferingId: string) {
    super(`No se encontró el curso del semestre con ID «${courseOfferingId}».`);
  }
}

export class InvalidInstrumentCriteriaError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}
