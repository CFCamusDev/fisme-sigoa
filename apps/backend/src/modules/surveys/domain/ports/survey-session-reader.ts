export interface SurveySessionSummary {
  readonly id: string;
  readonly sessionDate: string;
  readonly executionIds: readonly string[];
}

export interface SurveySessionReader {
  findById(id: string): Promise<SurveySessionSummary | null>;
}
