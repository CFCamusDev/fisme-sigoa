/** Resultado de un indicador en una medición revisada (Anexo 11, sección II; RN-078). */
export interface IndicatorResult {
  readonly id: string;
  readonly measurementId: string;
  readonly indicatorId: string;
  readonly achievedCount: number;
  readonly notAchievedCount: number;
  readonly evaluatedCount: number;
  /** Porcentaje de logro con 2 decimales; nulo si no hay estudiantes evaluados. */
  readonly percentage: number | null;
  readonly threshold: number;
  readonly target: number;
  readonly createdAt: Date;
}
