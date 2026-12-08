import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { IndicatorResult } from '../../domain/entities/indicator-result.js';
import type {
  IndicatorResultRepository,
  NewIndicatorResult,
} from '../../domain/ports/indicator-result-repository.js';
import { mapPrismaIndicatorResultRowToDomain } from './prisma-indicator-result-mapper.js';

export class PrismaIndicatorResultRepository implements IndicatorResultRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async listByMeasurement(measurementId: string): Promise<readonly IndicatorResult[]> {
    const rows = await this.dbProvider.get().indicatorResult.findMany({
      where: { measurementId },
      orderBy: [{ indicator: { code: 'asc' } }],
    });

    return rows.map(mapPrismaIndicatorResultRowToDomain);
  }

  async insertMany(
    measurementId: string,
    items: readonly NewIndicatorResult[],
  ): Promise<readonly IndicatorResult[]> {
    if (items.length === 0) {
      return [];
    }

    const rows = await this.dbProvider.get().indicatorResult.createManyAndReturn({
      data: items.map((item) => ({
        measurementId,
        indicatorId: item.indicatorId,
        achievedCount: item.achievedCount,
        notAchievedCount: item.notAchievedCount,
        evaluatedCount: item.evaluatedCount,
        percentage: item.percentage,
        threshold: item.threshold,
        target: item.target,
      })),
      skipDuplicates: true,
    });

    return rows.map(mapPrismaIndicatorResultRowToDomain);
  }
}
