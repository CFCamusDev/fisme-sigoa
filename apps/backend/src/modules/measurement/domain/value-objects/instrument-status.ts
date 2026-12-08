import {
  isExampleInstrument,
  type Instrument,
  type InstrumentStatus,
} from '../entities/instrument.js';
import { InstrumentNotEditableError } from '../errors/instrument-errors.js';

export const INSTRUMENT_STATUSES: readonly InstrumentStatus[] = [
  'DRAFT',
  'PENDING_APPROVAL',
  'RETURNED',
  'APPROVED',
  'OBSOLETE',
] as const;

export const EDITABLE_INSTRUMENT_STATUSES: readonly InstrumentStatus[] = [
  'DRAFT',
  'RETURNED',
] as const;

/** Verifica si el estado del instrumento permite editar su contenido (LS 5.10). */
export function isInstrumentStatusEditable(status: InstrumentStatus): boolean {
  return (EDITABLE_INSTRUMENT_STATUSES as readonly string[]).includes(status);
}

/** Exige que el instrumento esté en estado Borrador u Observado. */
export function assertInstrumentEditable(status: InstrumentStatus): void {
  if (!isInstrumentStatusEditable(status)) {
    throw new InstrumentNotEditableError(
      `El instrumento está en estado ${status} y solo puede editarse en borrador u observado.`,
    );
  }
}

/** Exige que el instrumento no sea un ejemplo institucional y esté en un estado editable (RS-003, LS 5.10). */
export function assertInstrumentContentEditable(
  instrument: Pick<Instrument, 'courseOfferingId' | 'status'>,
): void {
  if (isExampleInstrument(instrument)) {
    throw new InstrumentNotEditableError(
      'Un instrumento de ejemplo es solo de referencia y no puede modificarse.',
    );
  }
  assertInstrumentEditable(instrument.status);
}
