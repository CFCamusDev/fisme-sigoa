import type { InstrumentTypeValue } from '@sigoa/shared';

const INTEGER_FORMATTER = new Intl.NumberFormat('es-PE');

/** Formatea el puntaje máximo del instrumento (es-PE) y distingue instrumentos sin puntaje. */
export function formatInstrumentMaxScore(type: InstrumentTypeValue, maxScore: number): string {
  if (maxScore > 0) {
    return INTEGER_FORMATTER.format(maxScore);
  }
  return type === 'OBSERVATION_GUIDE' ? 'Sin puntaje (guía cualitativa)' : 'Sin puntaje';
}
