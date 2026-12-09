import type { IndicatorCriterion as PrismaIndicatorCriterionRow } from '../../../../shared/prisma/generated/client.js';
import type { IndicatorCriterion } from '../../domain/entities/indicator-criterion.js';

export function mapPrismaIndicatorCriterionRowToDomain(
  row: PrismaIndicatorCriterionRow,
): IndicatorCriterion {
  return {
    indicatorId: row.indicatorId,
    criterionId: row.criterionId,
  };
}
