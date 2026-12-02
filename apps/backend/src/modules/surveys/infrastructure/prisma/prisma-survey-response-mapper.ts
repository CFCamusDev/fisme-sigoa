import type { SurveyResponse as PrismaSurveyResponseRow } from '../../../../shared/prisma/generated/client.js';
import type { SurveyResponse } from '../../domain/entities/survey-response.js';

export function mapPrismaSurveyResponseRowToDomain(row: PrismaSurveyResponseRow): SurveyResponse {
  return {
    id: row.id,
    surveyId: row.surveyId,
    listMemberId: row.listMemberId,
    channel: row.channel,
    invitationId: row.invitationId,
    respondentName: row.respondentName,
    respondentPosition: row.respondentPosition,
    declarationAccepted: row.declarationAccepted,
    submittedAt: row.submittedAt,
    createdAt: row.createdAt,
  };
}
