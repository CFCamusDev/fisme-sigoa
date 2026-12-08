export interface GetAttributeHistoryCommand {
  readonly attributeId: string;
  readonly actorId: string;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export interface AttributeHistoryPointDto {
  readonly semesterCode: string;
  readonly version: number;
  readonly directAchievement: number | null;
  readonly indirectAchievement: number | null;
  readonly combinedAchievement: number;
  readonly target: number;
  readonly meetsTarget: boolean;
  readonly incomplete: boolean;
}

/** Serie cronológica (ascendente) del AG; vacía si aún no tiene resultados. */
export interface AttributeHistoryDto {
  readonly attributeId: string;
  readonly attributeCode: string;
  readonly attributeName: string;
  readonly points: readonly AttributeHistoryPointDto[];
}

export type GetAttributeHistoryResult = AttributeHistoryDto;
