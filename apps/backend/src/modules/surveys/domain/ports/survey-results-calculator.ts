export interface SurveyResultsSummary {
  readonly respondents: number;
  readonly items: number;
  readonly openQuestions: number;
}

export interface SurveyResultsCalculator {
  /**
   * Calculates and stores the final results of a survey inside the closing transaction
   * (RF-035, RF-040). Results are immutable once stored (RN-007).
   */
  calculate(surveyId: string, actorId: string): Promise<SurveyResultsSummary>;
}
