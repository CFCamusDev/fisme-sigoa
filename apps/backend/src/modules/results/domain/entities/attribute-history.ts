/** Resultado vigente de un AG en un semestre, con la meta de su snapshot (RF-063, RN-007). */
export interface AttributeHistoryEntry {
  readonly semesterCode: string;
  readonly semesterStartDate: Date;
  readonly version: number;
  readonly directAchievement: number | null;
  readonly indirectAchievement: number | null;
  readonly combinedAchievement: number;
  readonly target: number;
  readonly meetsTarget: boolean;
  readonly incomplete: boolean;
}
