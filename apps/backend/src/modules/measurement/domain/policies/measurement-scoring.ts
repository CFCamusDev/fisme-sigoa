import type { IndicatorCalculationMode } from '../entities/indicator.js';
import { InvalidMeasurementScoringError } from '../errors/measurement-errors.js';
import {
  calculateInstrumentMaxScore,
  type InstrumentLevelScoreInput,
} from './instrument-scoring.js';

export const VIGESIMAL_SCALE = 20;

export type ScoreMapInput =
  ReadonlyMap<string, number> | Readonly<Record<string, number | undefined>>;

export interface MeasurementIndicatorInput {
  readonly indicatorId: string;
  readonly code: string;
  readonly attributeId: string;
  readonly calculationMode: IndicatorCalculationMode;
  readonly criterionIds: readonly string[];
}

export interface MeasurementCriterionInput {
  readonly id: string;
  readonly levels: readonly InstrumentLevelScoreInput[];
}

export interface CalculateIndicatorResultsInput {
  readonly indicators: readonly MeasurementIndicatorInput[];
  readonly criteria: readonly MeasurementCriterionInput[];
  readonly scoresByCriterionId: ScoreMapInput;
  readonly threshold: number;
}

export interface IndicatorResultCalculation {
  readonly indicatorId: string;
  readonly code: string;
  readonly attributeId: string;
  readonly rawScore: number | null;
  readonly maxScore: number;
  readonly normalizedScore: number | null;
  readonly achieved: boolean | null;
}

export type DerivedStudentRecordStatus = 'PENDING' | 'EVALUATED';

function roundHalfUpTwoDecimals(numerator: number, denominator: number): number {
  return Math.floor((numerator * 200 + denominator) / (2 * denominator)) / 100;
}

function getScore(scoresByCriterionId: ScoreMapInput, criterionId: string): number | undefined {
  if (scoresByCriterionId instanceof Map) {
    return scoresByCriterionId.get(criterionId);
  }
  return (scoresByCriterionId as Readonly<Record<string, number | undefined>>)[criterionId];
}

function validateNonNegativeIntegerScore(score: number, criterionId: string): void {
  if (!Number.isInteger(score) || score < 0) {
    throw new InvalidMeasurementScoringError(
      `El puntaje del criterio «${criterionId}» debe ser un número entero mayor o igual a 0.`,
    );
  }
}

/**
 * Normaliza un puntaje acumulado a escala vigesimal (0–20) con aritmética entera
 * y redondeo mitad hacia arriba a 2 decimales (RS-052).
 */
export function normalizeToTwenty(sum: number, maxSum: number): number {
  if (!Number.isInteger(sum) || sum < 0) {
    throw new InvalidMeasurementScoringError(
      'El puntaje acumulado debe ser un número entero mayor o igual a 0.',
    );
  }
  if (!Number.isInteger(maxSum) || maxSum <= 0) {
    throw new InvalidMeasurementScoringError(
      'El puntaje máximo del indicador debe ser un entero mayor a 0.',
    );
  }
  return Math.floor((sum * 4000 + maxSum) / (2 * maxSum)) / 100;
}

/**
 * Calcula el resultado bruto, normalizado vigesimal y estado de logro por indicador
 * para un estudiante (RS-052, RN-073, RN-074).
 */
export function calculateIndicatorResults(
  input: CalculateIndicatorResultsInput,
): IndicatorResultCalculation[] {
  const { indicators, criteria, scoresByCriterionId, threshold } = input;

  if (!Number.isFinite(threshold) || threshold < 0 || threshold > VIGESIMAL_SCALE) {
    throw new InvalidMeasurementScoringError(
      `El umbral de logro debe estar entre 0 y ${VIGESIMAL_SCALE}.`,
    );
  }

  const maxScoreByCriterionId = new Map<string, number>();
  for (const criterion of criteria) {
    maxScoreByCriterionId.set(criterion.id, calculateInstrumentMaxScore([criterion]));
  }

  return indicators.map((indicator) => {
    if (indicator.criterionIds.length === 0) {
      throw new InvalidMeasurementScoringError(
        `El indicador «${indicator.code}» no tiene criterios asociados.`,
      );
    }

    let maxSum = 0;
    let sum = 0;
    let hasMissing = false;

    for (const criterionId of indicator.criterionIds) {
      const criterionMax = maxScoreByCriterionId.get(criterionId) ?? 0;
      maxSum += criterionMax;

      const score = getScore(scoresByCriterionId, criterionId);
      if (score === undefined || score === null) {
        hasMissing = true;
      } else {
        validateNonNegativeIntegerScore(score, criterionId);
        sum += score;
      }
    }

    if (maxSum <= 0) {
      throw new InvalidMeasurementScoringError(
        `El puntaje máximo del indicador «${indicator.code}» debe ser mayor a 0.`,
      );
    }

    const criterionCount = indicator.criterionIds.length;
    const maxScore =
      indicator.calculationMode === 'SUM' ? maxSum : roundHalfUpTwoDecimals(maxSum, criterionCount);

    if (hasMissing) {
      return {
        indicatorId: indicator.indicatorId,
        code: indicator.code,
        attributeId: indicator.attributeId,
        rawScore: null,
        maxScore,
        normalizedScore: null,
        achieved: null,
      };
    }

    const rawScore =
      indicator.calculationMode === 'SUM' ? sum : roundHalfUpTwoDecimals(sum, criterionCount);
    const normalizedScore = normalizeToTwenty(sum, maxSum);
    const achieved = normalizedScore >= threshold;

    return {
      indicatorId: indicator.indicatorId,
      code: indicator.code,
      attributeId: indicator.attributeId,
      rawScore,
      maxScore,
      normalizedScore,
      achieved,
    };
  });
}

/**
 * Indica si todos los criterios requeridos del instrumento cuentan con puntaje válido.
 */
export function isRecordComplete(
  criterionIds: readonly string[],
  scoresByCriterionId: ScoreMapInput,
): boolean {
  if (criterionIds.length === 0) {
    return false;
  }

  let complete = true;
  for (const criterionId of criterionIds) {
    const score = getScore(scoresByCriterionId, criterionId);
    if (score === undefined || score === null) {
      complete = false;
    } else {
      validateNonNegativeIntegerScore(score, criterionId);
    }
  }
  return complete;
}

/**
 * Deriva el estado del registro del estudiante (PENDING o EVALUATED) según
 * si completó todos los criterios del instrumento.
 */
export function deriveRecordStatus(
  criterionIds: readonly string[],
  scoresByCriterionId: ScoreMapInput,
): DerivedStudentRecordStatus {
  return isRecordComplete(criterionIds, scoresByCriterionId) ? 'EVALUATED' : 'PENDING';
}
