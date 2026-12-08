export interface DirectAttributeSource {
  readonly attributeId: string;
  /** Σ logrados de los `IndicatorResult` del AG en el semestre. */
  readonly achieved: number;
  /** Σ evaluados de los mismos resultados. */
  readonly evaluated: number;
  /** Umbrales `UMBRAL_LOGRADO` distintos de esos resultados (informativo). */
  readonly thresholds: readonly number[];
  readonly measurementsConsidered: number;
  /** Mediciones Revisadas con indicadores del AG que aún no tienen Anexo 11 generado. */
  readonly pendingMeasurements: number;
}

export interface DirectAchievementReader {
  /** Fuente del logro directo por AG de las mediciones Revisadas del semestre (RS-060, D5, D7). */
  listBySemester(semesterId: string): Promise<readonly DirectAttributeSource[]>;
}
