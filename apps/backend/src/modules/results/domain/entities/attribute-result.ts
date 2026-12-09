export type AchievementWeightsSource = 'PLAN_ASSESSMENT' | 'PARAMETERS';
export type AchievementTargetSource = 'PLAN_ASSESSMENT' | 'META_AG';

/**
 * Parámetros y conteos usados en un cálculo (RN-005, CA3): se guardan con cada versión para que
 * un resultado cerrado muestre sus valores originales aunque los parámetros cambien después.
 */
export interface AttributeResultSnapshot {
  readonly schemaVersion: 1;
  readonly weights: {
    readonly direct: number;
    readonly indirect: number;
    readonly source: AchievementWeightsSource;
  };
  readonly target: { readonly value: number; readonly source: AchievementTargetSource };
  /** Umbrales `UMBRAL_LOGRADO` distintos de los indicadores considerados (informativo). */
  readonly thresholds: readonly number[];
  readonly inputs: {
    readonly directAchieved: number;
    readonly directEvaluated: number;
    readonly indirectAchieved: number;
    readonly indirectAnswered: number;
  };
  readonly measurementsConsidered: number;
  readonly surveysConsidered: number;
  /** Mediciones Revisadas del semestre sin Anexo 11 generado (aún no aportan al directo). */
  readonly pendingMeasurements: number;
}

/** Resultado de un AG en un semestre y versión (RS-060). Solo inserción (RN-007). */
export interface AttributeResult {
  readonly id: string;
  readonly semesterId: string;
  readonly attributeId: string;
  readonly attributeCode: string;
  readonly attributeName: string;
  readonly version: number;
  readonly supersedesId: string | null;
  readonly directAchievement: number | null;
  readonly indirectAchievement: number | null;
  readonly combinedAchievement: number;
  readonly target: number;
  readonly meetsTarget: boolean;
  readonly incomplete: boolean;
  readonly parametersSnapshot: AttributeResultSnapshot;
  readonly calculatedBy: string;
  readonly calculatedAt: Date;
}
