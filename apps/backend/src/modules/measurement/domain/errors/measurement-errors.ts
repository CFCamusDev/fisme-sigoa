import { statusLabelEs } from '@sigoa/shared';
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
    super(`La medición en estado ${statusLabelEs(status)} no permite modificar calificaciones.`);
  }
}

export class DisabledStudentNotScorableError extends ConflictError {
  constructor(studentId: string) {
    super(`El estudiante «${studentId}» está inhabilitado y no puede ser calificado.`);
  }
}

export class InvalidReturnObservationsError extends ValidationError {
  constructor(reason: string) {
    super(reason);
  }
}

export class MeasurementInvalidTransitionError extends ConflictError {
  constructor(from: string, to: string) {
    const toLabel = statusLabelEs(to);
    super(
      from === to
        ? `La medición ya está en estado ${toLabel}.`
        : `La medición en estado ${statusLabelEs(from)} no puede pasar a ${toLabel}.`,
    );
  }
}

export class InvalidParametersSnapshotError extends ConflictError {
  constructor(key: string) {
    super(`El parámetro «${key}» no tiene un valor numérico válido para el snapshot.`);
  }
}

export interface MissingMeasurementStudent {
  readonly code: string;
  readonly fullName: string;
}

export const MEASUREMENT_INCOMPLETE_DETAILS_LIMIT = 50;

export class MeasurementIncompleteError extends ConflictError {
  constructor(missing: readonly MissingMeasurementStudent[]) {
    super(
      `No se puede enviar: faltan ${missing.length} estudiante(s) sin puntaje ni «No evaluado».`,
      missing.slice(0, MEASUREMENT_INCOMPLETE_DETAILS_LIMIT).map((student) => ({
        path: `records.${student.code}`,
        message: `Falta el puntaje o el motivo de «No evaluado» de ${student.fullName}.`,
      })),
    );
  }
}

export class MeasurementNotReviewedError extends ConflictError {
  constructor(measurementId: string) {
    super(
      `El Anexo 11 solo se genera para mediciones revisadas; la medición «${measurementId}» aún no lo está.`,
    );
  }
}

export class MeasurementSnapshotMissingError extends ConflictError {
  constructor(measurementId: string, key: string) {
    super(
      `La medición «${measurementId}» no guarda el parámetro «${key}» en su snapshot de revisión.`,
    );
  }
}

export class Annex11InconsistentRecordError extends ConflictError {
  constructor(reason: string) {
    super(`Los registros de la medición no permiten procesar el Anexo 11: ${reason}`);
  }
}

export class Annex11TemplateNotPublishedError extends ConflictError {
  constructor() {
    super('No existe una versión publicada de la plantilla FO-11 para exportar el Anexo 11.');
  }
}
