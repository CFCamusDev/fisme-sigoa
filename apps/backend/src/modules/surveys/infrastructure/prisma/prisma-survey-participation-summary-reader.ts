import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { computeParticipationCounts } from '../../domain/policies/participation-counts.js';
import type {
  SurveyParticipationCounts,
  SurveyParticipationSummaryReader,
} from '../../domain/ports/survey-participation-summary-reader.js';

export class PrismaSurveyParticipationSummaryReader implements SurveyParticipationSummaryReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async getCounts(surveyId: string, now: Date): Promise<SurveyParticipationCounts> {
    const db = this.dbProvider.get();

    const [invitations, responses] = await Promise.all([
      db.invitation.findMany({
        where: { surveyId },
        select: { listMemberId: true, status: true, expiresAt: true },
      }),
      db.surveyResponse.findMany({
        where: { surveyId },
        select: { listMemberId: true },
      }),
    ]);

    return computeParticipationCounts({
      invitations,
      respondedMemberIds: new Set(responses.map((response) => response.listMemberId)),
      now,
    });
  }
}
