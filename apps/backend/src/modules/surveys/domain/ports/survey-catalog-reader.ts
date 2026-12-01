export interface SurveyCatalogItemSummary {
  readonly id: string;
  readonly code: string;
  readonly statement: string;
}

export interface SurveyCatalogReader {
  listObjectives(versionId: string): Promise<readonly SurveyCatalogItemSummary[]>;
  listAttributes(versionId: string): Promise<readonly SurveyCatalogItemSummary[]>;
  findItems(params: {
    readonly objectiveIds: readonly string[];
    readonly attributeIds: readonly string[];
  }): Promise<readonly SurveyCatalogItemSummary[]>;
}
