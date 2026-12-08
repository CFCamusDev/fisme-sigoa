import type { CourseMeasurementStatus } from '../entities/course-measurement.js';
import type { StudentRecordStatus } from '../entities/student-record.js';
import {
  InvalidParametersSnapshotError,
  InvalidReturnObservationsError,
  MeasurementInvalidTransitionError,
} from '../errors/measurement-errors.js';

export const RETURN_OBSERVATIONS_MAX_LENGTH = 1000;

export type ParametersSnapshot = Readonly<Record<string, number>>;

function assertStatus(
  current: CourseMeasurementStatus,
  expected: CourseMeasurementStatus,
  target: CourseMeasurementStatus,
): void {
  if (current !== expected) {
    throw new MeasurementInvalidTransitionError(current, target);
  }
}

/** Enviar solo es posible desde «En registro» (LS 5.11). */
export function assertCanSubmit(status: CourseMeasurementStatus): void {
  assertStatus(status, 'IN_PROGRESS', 'SENT');
}

/** Devolver solo es posible desde «Enviada»; vuelve a «En registro» (CA2). */
export function assertCanReturn(status: CourseMeasurementStatus): void {
  assertStatus(status, 'SENT', 'IN_PROGRESS');
}

/** Revisar solo es posible desde «Enviada» (CA3). */
export function assertCanReview(status: CourseMeasurementStatus): void {
  assertStatus(status, 'SENT', 'REVIEWED');
}

/** Registros que aún no tienen todos sus puntajes ni el motivo de «No evaluado» (CA1). */
export function findIncompleteRecords<T extends { readonly status: StudentRecordStatus }>(
  records: readonly T[],
): readonly T[] {
  return records.filter((record) => record.status === 'PENDING');
}

/** Las observaciones de la devolución son obligatorias (RF-059) y acotadas. */
export function normalizeReturnObservations(observations: string | null | undefined): string {
  const trimmed = (observations ?? '').trim();
  if (trimmed.length === 0) {
    throw new InvalidReturnObservationsError(
      'Las observaciones de la devolución son obligatorias.',
    );
  }
  if (trimmed.length > RETURN_OBSERVATIONS_MAX_LENGTH) {
    throw new InvalidReturnObservationsError(
      `Las observaciones no pueden superar los ${RETURN_OBSERVATIONS_MAX_LENGTH} caracteres.`,
    );
  }
  return trimmed;
}

/**
 * Copia inmutable de los parámetros vigentes con claves ordenadas, que se guarda al pasar a
 * «Revisada» (RS-054). Solo admite números finitos.
 */
export function buildParametersSnapshot(
  values: Readonly<Record<string, number>>,
): ParametersSnapshot {
  const snapshot: Record<string, number> = {};
  for (const key of Object.keys(values).sort()) {
    const value = values[key];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new InvalidParametersSnapshotError(key);
    }
    snapshot[key] = value;
  }
  return Object.freeze(snapshot);
}
