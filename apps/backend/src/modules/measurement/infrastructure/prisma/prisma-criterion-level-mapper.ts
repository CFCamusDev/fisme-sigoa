import type { CriterionLevel as PrismaCriterionLevelRow } from '../../../../shared/prisma/generated/client.js';
import type { CriterionLevel } from '../../domain/entities/criterion-level.js';

export function mapPrismaCriterionLevelRowToDomain(row: PrismaCriterionLevelRow): CriterionLevel {
  return {
    id: row.id,
    criterionId: row.criterionId,
    order: row.order,
    label: row.label,
    descriptor: row.descriptor,
    score: row.score,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
