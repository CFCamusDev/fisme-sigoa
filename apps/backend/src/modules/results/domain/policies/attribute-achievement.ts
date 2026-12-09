import {
  InvalidAchievementInputError,
  InvalidAchievementWeightsError,
} from '../errors/results-errors.js';
import { evaluateTargetCompliance } from './target-compliance.js';

/** Conteos del logro directo de un AG: estudiantes que lograron frente a los evaluados (RN-078). */
export interface DirectAchievementInput {
  readonly achieved: number;
  readonly evaluated: number;
}

/** Conteos del logro indirecto de un AG: respuestas que cuentan como logro frente al total (RN-085). */
export interface IndirectAchievementInput {
  readonly achieved: number;
  readonly answered: number;
}

/** Pesos enteros (porcentaje) de cada tipo de medición (RN-086). */
export interface AchievementWeights {
  readonly direct: number;
  readonly indirect: number;
}

export interface AttributeAchievementInput {
  readonly direct: DirectAchievementInput | null;
  readonly indirect: IndirectAchievementInput | null;
  readonly weights: AchievementWeights;
  /** Meta del AG en porcentaje entero. */
  readonly target: number;
}

export interface AttributeAchievement {
  /** Porcentaje con 2 decimales, o `null` si el AG no tiene medición directa. */
  readonly direct: number | null;
  readonly indirect: number | null;
  readonly combined: number;
  readonly target: number;
  readonly meetsTarget: boolean;
  /** RS-061: falta una de las dos mediciones y el combinado usa solo la disponible. */
  readonly incomplete: boolean;
}

/** Las cuentas se hacen en centésimas enteras de porcentaje para evitar errores de coma flotante. */
const HUNDREDTHS = 100;
const FULL_PERCENT_IN_HUNDREDTHS = 10_000;

function assertCount(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw new InvalidAchievementInputError(`${label} debe ser un entero mayor o igual a cero.`);
  }
}

function assertWeights(weights: AchievementWeights): void {
  for (const [label, value] of [
    ['El peso de la medición directa', weights.direct],
    ['El peso de la medición indirecta', weights.indirect],
  ] as const) {
    if (!Number.isInteger(value) || value < 0) {
      throw new InvalidAchievementWeightsError(`${label} debe ser un entero mayor o igual a cero.`);
    }
  }
  if (weights.direct + weights.indirect <= 0) {
    throw new InvalidAchievementWeightsError('La suma de los pesos debe ser mayor que cero.');
  }
}

function toHundredths(achieved: number, total: number, label: string): number | null {
  assertCount(achieved, `Los logrados de la medición ${label}`);
  assertCount(total, `El total de la medición ${label}`);
  if (achieved > total) {
    throw new InvalidAchievementInputError(
      `Los logrados de la medición ${label} no pueden superar al total.`,
    );
  }
  if (total === 0) {
    return null;
  }
  return Math.round((achieved * FULL_PERCENT_IN_HUNDREDTHS) / total);
}

/**
 * Logro de un AG (RF-061, RS-060, RS-061): directo = logrados / evaluados, indirecto = respuestas
 * que cuentan como logro / respuestas, combinado = Σ peso × logro. Con una sola medición el
 * combinado es esa medición y el resultado queda «incompleto». Sin ninguna devuelve `null`.
 */
export function calculateAttributeAchievement(
  input: AttributeAchievementInput,
): AttributeAchievement | null {
  assertWeights(input.weights);

  const direct = input.direct
    ? toHundredths(input.direct.achieved, input.direct.evaluated, 'directa')
    : null;
  const indirect = input.indirect
    ? toHundredths(input.indirect.achieved, input.indirect.answered, 'indirecta')
    : null;

  if (direct === null && indirect === null) {
    return null;
  }

  let combined: number;
  if (direct !== null && indirect !== null) {
    combined = Math.round(
      (input.weights.direct * direct + input.weights.indirect * indirect) /
        (input.weights.direct + input.weights.indirect),
    );
  } else {
    combined = (direct ?? indirect) as number;
  }

  return {
    direct: direct === null ? null : direct / HUNDREDTHS,
    indirect: indirect === null ? null : indirect / HUNDREDTHS,
    combined: combined / HUNDREDTHS,
    target: input.target,
    meetsTarget: evaluateTargetCompliance({ combined: combined / HUNDREDTHS, target: input.target })
      .meetsTarget,
    incomplete: direct === null || indirect === null,
  };
}
