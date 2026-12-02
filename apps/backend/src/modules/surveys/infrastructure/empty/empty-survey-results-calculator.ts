import type { SurveyResultsCalculator } from '../../domain/ports/survey-results-calculator.js';

/**
 * Adaptador temporal de cálculo de resultados hasta que HU-040 implemente la consolidación.
 */
export class EmptySurveyResultsCalculator implements SurveyResultsCalculator {
  async calculate(_surveyId: string): Promise<void> {}
}
