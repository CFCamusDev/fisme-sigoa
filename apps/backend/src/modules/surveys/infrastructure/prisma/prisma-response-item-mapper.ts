import type { ResponseItem as PrismaResponseItemRow } from '../../../../shared/prisma/generated/client.js';
import type { ResponseItem } from '../../domain/entities/response-item.js';

export function mapPrismaResponseItemRowToDomain(row: PrismaResponseItemRow): ResponseItem {
  return {
    id: row.id,
    responseId: row.responseId,
    questionId: row.questionId,
    scaleLevelId: row.scaleLevelId,
    value: row.value,
    openText: row.openText,
    createdAt: row.createdAt,
  };
}
