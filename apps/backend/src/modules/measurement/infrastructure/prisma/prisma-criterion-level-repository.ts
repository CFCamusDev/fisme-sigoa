import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { CriterionLevel } from '../../domain/entities/criterion-level.js';
import type {
  CriterionLevelRepository,
  ReplaceCriterionLevelsInput,
} from '../../domain/ports/criterion-level-repository.js';
import { mapPrismaCriterionLevelRowToDomain } from './prisma-criterion-level-mapper.js';

export class PrismaCriterionLevelRepository implements CriterionLevelRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async listByInstrument(instrumentId: string): Promise<readonly CriterionLevel[]> {
    const rows = await this.dbProvider.get().criterionLevel.findMany({
      where: {
        criterion: {
          instrumentId,
        },
      },
      orderBy: [{ criterion: { order: 'asc' } }, { order: 'asc' }],
    });

    return rows.map(mapPrismaCriterionLevelRowToDomain);
  }

  async replaceForCriteria(input: ReplaceCriterionLevelsInput): Promise<readonly CriterionLevel[]> {
    const db = this.dbProvider.get();

    if (input.criterionIds.length > 0) {
      await db.criterionLevel.deleteMany({
        where: {
          criterionId: { in: [...input.criterionIds] },
        },
      });
    }

    if (input.levels.length > 0) {
      await db.criterionLevel.createMany({
        data: input.levels.map((level) => ({
          id: level.id,
          criterionId: level.criterionId,
          order: level.order,
          label: level.label,
          descriptor: level.descriptor,
          score: level.score,
        })),
      });
    }

    if (input.criterionIds.length === 0) {
      return [];
    }

    const rows = await db.criterionLevel.findMany({
      where: {
        criterionId: { in: [...input.criterionIds] },
      },
      orderBy: [{ criterion: { order: 'asc' } }, { order: 'asc' }],
    });

    return rows.map(mapPrismaCriterionLevelRowToDomain);
  }
}
