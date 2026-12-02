export interface SurveyResultsCalculator {
  calculate(surveyId: string): Promise<void>;
}
