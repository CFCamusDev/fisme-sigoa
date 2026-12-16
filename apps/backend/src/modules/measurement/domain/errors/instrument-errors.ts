import { statusLabelEs } from '@sigoa/shared';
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

export class InstrumentCopySourceNotAllowedError extends ConflictError {
  constructor(reason = 'El instrumento seleccionado no puede utilizarse como origen de copia.') {
    super(reason);
  }
}

export class InstrumentCourseOfferingNotAssignedError extends ConflictError {
  constructor(courseOfferingId: string) {
    super(`El curso del semestre «${courseOfferingId}» aún no tiene docente asignado.`);
  }
}

export class InvalidInstrumentTransitionError extends ConflictError {
  constructor(from: string, to: string) {
    const toLabel = statusLabelEs(to);
    super(
      from === to
        ? `No es posible cambiar el estado del instrumento porque ya está ${toLabel}.`
        : `No es posible pasar el instrumento de estado ${statusLabelEs(from)} a ${toLabel}.`,
    );
  }
}

export class InstrumentNotSubmittableError extends ConflictError {
  readonly reasons: readonly string[];

  constructor(reasons: readonly string[]) {
    super(`El instrumento no puede enviarse a aprobación: ${reasons.join(' ')}`);
    this.reasons = reasons;
  }
}

export class InstrumentObservationRequiredError extends ValidationError {
  constructor(reason = 'Debes ingresar un comentario al observar el instrumento.') {
    super(reason);
  }
}
