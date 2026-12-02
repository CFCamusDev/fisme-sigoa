import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  SurveyParticipationCounts,
  SurveyParticipationSummaryReader,
} from '../../domain/ports/survey-participation-summary-reader.js';

export class PrismaSurveyParticipationSummaryReader implements SurveyParticipationSummaryReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async getCounts(surveyId: string, now: Date): Promise<SurveyParticipationCounts> {
    const db = this.dbProvider.get();
    const active = ['PENDING', 'SENT'] as const;

    const [invited, answered, pending, expiredStored, expiredOverdue] = await Promise.all([
      db.invitation.count({ where: { surveyId, status: { not: 'REVOKED' } } }),
      db.surveyResponse.count({ where: { surveyId } }),
      db.invitation.count({
        where: { surveyId, status: { in: [...active] }, expiresAt: { gt: now } },
      }),
      db.invitation.count({ where: { surveyId, status: 'EXPIRED' } }),
      db.invitation.count({
        where: { surveyId, status: { in: [...active] }, expiresAt: { lte: now } },
      }),
    ]);

    return { invited, answered, pending, expired: expiredStored + expiredOverdue };
  }
}
