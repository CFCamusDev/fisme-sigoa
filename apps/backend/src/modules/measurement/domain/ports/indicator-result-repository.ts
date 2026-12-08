import type { IndicatorResult } from '../entities/indicator-result.js';

export interface NewIndicatorResult {
  readonly indicatorId: string;
  readonly achievedCount: number;
  readonly notAchievedCount: number;
  readonly evaluatedCount: number;
  readonly percentage: number | null;
  readonly threshold: number;
  readonly target: number;
}

export interface IndicatorResultRepository {
  listByMeasurement(measurementId: string): Promise<readonly IndicatorResult[]>;
  /**
   * Inserta los resultados que aún no existen (único por medición e indicador) y devuelve
   * solo las filas realmente insertadas; nunca actualiza una fila existente.
   */
  insertMany(
    measurementId: string,
    items: readonly NewIndicatorResult[],
  ): Promise<readonly IndicatorResult[]>;
}
