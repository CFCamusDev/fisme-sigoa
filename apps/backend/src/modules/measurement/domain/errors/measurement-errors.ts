import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../../shared/errors/app-error.js';

export class InvalidMeasurementScoringError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}

export class InvalidNotEvaluatedReasonError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}

export class InvalidScoreSelectionError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}

export class CourseMeasurementNotFoundError extends NotFoundError {
  constructor(measurementId: string) {
    super(`No se encontró la medición de curso con ID «${measurementId}».`);
  }
}

export class StudentRecordNotFoundError extends NotFoundError {
  constructor(measurementId: string, studentId: string) {
    super(
      `No se encontró el registro del estudiante «${studentId}» en la medición «${measurementId}».`,
    );
  }
}

export class MeasurementInstrumentNotApprovedError extends ConflictError {
  constructor(instrumentId: string) {
    super(`El instrumento «${instrumentId}» debe estar aprobado para iniciar la medición.`);
  }
}

export class MeasurementInstrumentMismatchError extends ConflictError {
  constructor(instrumentId: string, courseOfferingId: string) {
    super(
      `El instrumento «${instrumentId}» no pertenece al curso del semestre «${courseOfferingId}».`,
    );
  }
}

export class InstrumentNotMeasurableError extends ConflictError {
  constructor(reason = 'El instrumento no tiene puntaje máximo medible para calificar.') {
    super(reason);
  }
}

export class CourseHasNoEnrolledStudentsError extends ConflictError {
  constructor(courseOfferingId: string) {
    super(`El curso del semestre «${courseOfferingId}» no tiene estudiantes matriculados.`);
  }
}

export class MeasurementNotEditableError extends ConflictError {
  constructor(status: string) {
    super(`La medición en estado ${status} no permite modificar calificaciones.`);
  }
}
