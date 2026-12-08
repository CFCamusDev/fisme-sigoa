import {
  isExampleInstrument,
  type Instrument,
  type InstrumentStatus,
} from '../entities/instrument.js';
import {
  InstrumentNotSubmittableError,
  InstrumentObservationRequiredError,
  InvalidInstrumentTransitionError,
} from '../errors/instrument-errors.js';

export const INSTRUMENT_OBSERVATION_MAX_LENGTH = 1000;

/** Transiciones permitidas en el ciclo de aprobación del instrumento (LS 5.10). */
export const INSTRUMENT_TRANSITIONS: Readonly<
  Record<InstrumentStatus, readonly InstrumentStatus[]>
> = {
  DRAFT: ['PENDING_APPROVAL'],
  RETURNED: ['PENDING_APPROVAL'],
  PENDING_APPROVAL: ['RETURNED', 'APPROVED'],
  APPROVED: ['OBSOLETE'],
  OBSOLETE: [],
};

/** Indica si una transición de estado está permitida por la matriz de dominio. */
export function canTransitionInstrument(from: InstrumentStatus, to: InstrumentStatus): boolean {
  return INSTRUMENT_TRANSITIONS[from].includes(to);
}

/** Exige que la transición de estado sea válida según LS 5.10. */
export function assertInstrumentTransition(from: InstrumentStatus, to: InstrumentStatus): void {
  if (!canTransitionInstrument(from, to)) {
    throw new InvalidInstrumentTransitionError(from, to);
  }
}

/** Exige que el instrumento no sea un ejemplo institucional y pueda pasar a En aprobación. */
export function assertInstrumentSubmittable(
  instrument: Pick<Instrument, 'courseOfferingId' | 'status'>,
): void {
  if (isExampleInstrument(instrument)) {
    throw new InstrumentNotSubmittableError([
      'Un instrumento de ejemplo no puede enviarse a aprobación.',
    ]);
  }
  assertInstrumentTransition(instrument.status, 'PENDING_APPROVAL');
}

/** Normaliza y valida el comentario obligatorio al observar un instrumento (RF-057). */
export function planObservation(comment: string): string {
  const trimmed = comment.trim();
  if (trimmed.length === 0) {
    throw new InstrumentObservationRequiredError();
  }
  if (trimmed.length > INSTRUMENT_OBSERVATION_MAX_LENGTH) {
    throw new InstrumentObservationRequiredError(
      `La observación no puede superar ${INSTRUMENT_OBSERVATION_MAX_LENGTH} caracteres.`,
    );
  }
  return trimmed;
}
