import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { SurveyParticipationReader } from '../../domain/ports/survey-participation-reader.js';

export class PrismaSurveyParticipationReader implements SurveyParticipationReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async countAnswered(surveyId: string): Promise<number> {
    return this.dbProvider.get().surveyResponse.count({
      where: { surveyId },
    });
  }
}
