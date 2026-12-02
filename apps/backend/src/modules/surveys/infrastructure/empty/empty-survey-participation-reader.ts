import type { SurveyParticipationReader } from '../../domain/ports/survey-participation-reader.js';

/**
 * Adaptador temporal de participación hasta que HU-038 implemente las respuestas reales.
 */
export class EmptySurveyParticipationReader implements SurveyParticipationReader {
  async countAnswered(_surveyId: string): Promise<number> {
    return 0;
  }
}
