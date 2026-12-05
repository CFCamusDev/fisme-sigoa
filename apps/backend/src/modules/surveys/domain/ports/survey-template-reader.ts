export interface SurveyTemplateVersionSummary {
  readonly code: string;
  readonly versionId: string;
}

export interface SurveyTemplateReader {
  findPublishedVersions(codes: readonly string[]): Promise<readonly SurveyTemplateVersionSummary[]>;
}
