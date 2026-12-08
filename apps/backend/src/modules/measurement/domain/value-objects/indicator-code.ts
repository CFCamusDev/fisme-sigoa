import { InvalidIndicatorMappingError } from '../errors/indicator-errors.js';

const MIN_INDICATOR_POSITION = 1;
const MAX_INDICATOR_POSITION = 30;

/**
 * Formatea el código posicional de un indicador (`ID01` a `ID30`).
 */
export function formatIndicatorCode(position: number): string {
  if (
    !Number.isInteger(position) ||
    position < MIN_INDICATOR_POSITION ||
    position > MAX_INDICATOR_POSITION
  ) {
    throw new InvalidIndicatorMappingError(
      `La posición del indicador debe ser un entero entre ${MIN_INDICATOR_POSITION} y ${MAX_INDICATOR_POSITION}.`,
    );
  }

  return `ID${String(position).padStart(2, '0')}`;
}
