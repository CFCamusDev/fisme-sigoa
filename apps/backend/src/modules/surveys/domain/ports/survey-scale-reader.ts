export interface SurveyScaleSummary {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

export interface SurveyScaleReader {
  findByCodes(codes: readonly string[]): Promise<readonly SurveyScaleSummary[]>;
  findByIds(ids: readonly string[]): Promise<readonly SurveyScaleSummary[]>;
}
