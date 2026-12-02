export interface SurveyParticipationCounts {
  readonly invited: number;
  readonly answered: number;
  readonly pending: number;
  readonly expired: number;
}

export interface SurveyParticipationSummaryReader {
  getCounts(surveyId: string, now: Date): Promise<SurveyParticipationCounts>;
}
