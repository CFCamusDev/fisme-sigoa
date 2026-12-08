import type { IndicatorResult as PrismaIndicatorResultRow } from '../../../../shared/prisma/generated/client.js';
import type { IndicatorResult } from '../../domain/entities/indicator-result.js';

export function mapPrismaIndicatorResultRowToDomain(
  row: PrismaIndicatorResultRow,
): IndicatorResult {
  return {
    id: row.id,
    measurementId: row.measurementId,
    indicatorId: row.indicatorId,
    achievedCount: row.achievedCount,
    notAchievedCount: row.notAchievedCount,
    evaluatedCount: row.evaluatedCount,
    percentage: row.percentage === null ? null : row.percentage.toNumber(),
    threshold: row.threshold.toNumber(),
    target: row.target,
    createdAt: row.createdAt,
  };
}
