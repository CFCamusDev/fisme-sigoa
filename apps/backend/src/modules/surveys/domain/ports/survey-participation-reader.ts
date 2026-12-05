export interface SurveyParticipationReader {
  countAnswered(surveyId: string): Promise<number>;
}
