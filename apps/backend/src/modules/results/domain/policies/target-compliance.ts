import { InvalidAchievementInputError } from '../errors/results-errors.js';

export interface TargetComplianceInput {
  /** Logro combinado en porcentaje (0–100, hasta 2 decimales). */
  readonly combined: number;
  /** Meta del AG en porcentaje entero (0–100). */
  readonly target: number;
}

export interface TargetCompliance {
  readonly meetsTarget: boolean;
  /** Puntos porcentuales que faltan para la meta; 0 si la cumple (RS-062). */
  readonly shortfall: number;
}

const HUNDREDTHS = 100;

function toHundredths(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0 || value > 100) {
    throw new InvalidAchievementInputError(`${label} debe estar entre 0 y 100.`);
  }
  return Math.round(value * HUNDREDTHS);
}

/**
 * Compara el logro combinado con la meta del AG (RF-062, RS-062). Las cuentas se hacen en
 * centésimas enteras de porcentaje, como el cálculo del logro, para evitar errores de coma flotante.
 */
export function evaluateTargetCompliance(input: TargetComplianceInput): TargetCompliance {
  const combined = toHundredths(input.combined, 'El logro combinado');
  const target = toHundredths(input.target, 'La meta');
  return {
    meetsTarget: combined >= target,
    shortfall: Math.max(0, target - combined) / HUNDREDTHS,
  };
}
