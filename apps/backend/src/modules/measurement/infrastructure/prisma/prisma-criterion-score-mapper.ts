import type { CriterionScore as PrismaCriterionScoreRow } from '../../../../shared/prisma/generated/client.js';
import type { CriterionScore } from '../../domain/entities/criterion-score.js';

export function mapPrismaCriterionScoreRowToDomain(row: PrismaCriterionScoreRow): CriterionScore {
  return {
    recordId: row.recordId,
    criterionId: row.criterionId,
    levelId: row.levelId,
    score: row.score,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
