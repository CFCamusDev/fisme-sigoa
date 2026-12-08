import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { CriterionScore } from '../../domain/entities/criterion-score.js';
import type {
  CriterionScoreRepository,
  UpsertCriterionScoreItem,
} from '../../domain/ports/criterion-score-repository.js';
import { mapPrismaCriterionScoreRowToDomain } from './prisma-criterion-score-mapper.js';

export class PrismaCriterionScoreRepository implements CriterionScoreRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async upsertMany(recordId: string, scores: readonly UpsertCriterionScoreItem[]): Promise<void> {
    if (scores.length === 0) {
      return;
    }

    const db = this.dbProvider.get();
    for (const item of scores) {
      await db.criterionScore.upsert({
        where: {
          recordId_criterionId: {
            recordId,
            criterionId: item.criterionId,
          },
        },
        create: {
          recordId,
          criterionId: item.criterionId,
          levelId: item.levelId,
          score: item.score,
        },
        update: {
          levelId: item.levelId,
          score: item.score,
        },
      });
    }
  }

  async deleteByCriteria(recordId: string, criterionIds: readonly string[]): Promise<number> {
    if (criterionIds.length === 0) {
      return 0;
    }

    const result = await this.dbProvider.get().criterionScore.deleteMany({
      where: {
        recordId,
        criterionId: { in: [...criterionIds] },
      },
    });

    return result.count;
  }

  async deleteAllByRecord(recordId: string): Promise<number> {
    const result = await this.dbProvider.get().criterionScore.deleteMany({
      where: { recordId },
    });

    return result.count;
  }

  async listByRecord(recordId: string): Promise<readonly CriterionScore[]> {
    const rows = await this.dbProvider.get().criterionScore.findMany({
      where: { recordId },
      orderBy: [{ criterionId: 'asc' }],
    });

    return rows.map(mapPrismaCriterionScoreRowToDomain);
  }

  async listByRecords(recordIds: readonly string[]): Promise<readonly CriterionScore[]> {
    if (recordIds.length === 0) {
      return [];
    }

    const rows = await this.dbProvider.get().criterionScore.findMany({
      where: {
        recordId: { in: [...recordIds] },
      },
      orderBy: [{ recordId: 'asc' }, { criterionId: 'asc' }],
    });

    return rows.map(mapPrismaCriterionScoreRowToDomain);
  }
}
