import type { InstrumentType } from '../entities/instrument.js';

export const INSTRUMENT_TYPES: readonly InstrumentType[] = [
  'RUBRIC',
  'CHECKLIST',
  'OBSERVATION_GUIDE',
] as const;

/** Verifica si una cadena corresponde a un tipo válido de instrumento (RF-055). */
export function isInstrumentType(value: string): value is InstrumentType {
  return (INSTRUMENT_TYPES as readonly string[]).includes(value);
}
