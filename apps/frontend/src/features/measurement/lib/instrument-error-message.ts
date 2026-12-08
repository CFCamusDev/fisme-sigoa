import type { InstrumentTypeDto } from '@sigoa/shared';
import { ApiError } from '@/lib/api-error';
import { readableApiMessage } from '@/lib/validation-errors';

export function getInstrumentErrorMessage(error: unknown, fallback: string): string {
  if (!(error instanceof ApiError)) {
    return fallback;
  }

  if (error.status === 400 || error.status === 404 || error.status === 409) {
    return readableApiMessage(error, fallback);
  }

  if (error.status === 403) {
    return 'No tienes permiso para realizar esta acción sobre este instrumento.';
  }

  if (error.status !== undefined && error.status >= 500) {
    return 'Ocurrió un error inesperado en el servidor. Inténtalo nuevamente.';
  }

  return readableApiMessage(error, fallback);
}

const INSTRUMENT_TYPE_LABELS: Readonly<Record<InstrumentTypeDto, string>> = {
  RUBRIC: 'Rúbrica analítica',
  CHECKLIST: 'Lista de cotejo',
  OBSERVATION_GUIDE: 'Guía de observación',
};

export function formatInstrumentType(type: InstrumentTypeDto): string {
  return INSTRUMENT_TYPE_LABELS[type];
}
