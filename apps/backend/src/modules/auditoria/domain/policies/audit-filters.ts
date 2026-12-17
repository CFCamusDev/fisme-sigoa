import { InvalidAuditDateRangeError } from '../errors/invalid-audit-date-range-error.js';

/** Lima no usa horario de verano: el desfase respecto de UTC es fijo (UTC-5). */
const PROGRAM_UTC_OFFSET = '-05:00';
const DAY_MS = 24 * 60 * 60 * 1000;

export interface AuditDateInput {
  /** `AAAA-MM-DD`, día de `America/Lima`, inclusive. */
  readonly from?: string | undefined;
  /** `AAAA-MM-DD`, día de `America/Lima`, inclusive. */
  readonly to?: string | undefined;
}

export interface AuditOccurredRange {
  /** Instante inicial, inclusive. */
  readonly occurredFrom?: Date;
  /** Instante final, exclusivo (inicio del día siguiente al `to`). */
  readonly occurredBefore?: Date;
}

function startOfLimaDay(date: string): Date {
  return new Date(`${date}T00:00:00.000${PROGRAM_UTC_OFFSET}`);
}

/**
 * Convierte el rango de días de `America/Lima` en instantes (D8 del plan): `from` incluye todo el
 * día y `to` incluye hasta el último milisegundo de su día. Un rango invertido es un error tipado.
 */
export function buildOccurredRange(input: AuditDateInput): AuditOccurredRange {
  const from = input.from ? startOfLimaDay(input.from) : undefined;
  const toStart = input.to ? startOfLimaDay(input.to) : undefined;
  if (from && toStart && from.getTime() > toStart.getTime()) {
    throw new InvalidAuditDateRangeError();
  }
  return {
    ...(from ? { occurredFrom: from } : {}),
    ...(toStart ? { occurredBefore: new Date(toStart.getTime() + DAY_MS) } : {}),
  };
}
