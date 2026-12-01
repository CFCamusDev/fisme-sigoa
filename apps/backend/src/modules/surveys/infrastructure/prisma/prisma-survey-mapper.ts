import type { Survey as PrismaSurveyRow } from '../../../../shared/prisma/generated/client.js';
import type { Survey } from '../../domain/entities/survey.js';

export function mapPrismaSurveyRowToDomain(row: PrismaSurveyRow): Survey {
  return {
    id: row.id,
    sessionId: row.sessionId,
    title: row.title,
    status: row.status,
    minParticipation: row.minParticipation,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
