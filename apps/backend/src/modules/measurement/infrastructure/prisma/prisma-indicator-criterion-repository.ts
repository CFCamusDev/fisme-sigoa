import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { IndicatorCriterion } from '../../domain/entities/indicator-criterion.js';
import { IndicatorAlreadyMappedError } from '../../domain/errors/indicator-errors.js';
import type {
  IndicatorCriterionRepository,
  ReplaceIndicatorCriteriaInput,
} from '../../domain/ports/indicator-criterion-repository.js';
import { mapPrismaIndicatorCriterionRowToDomain } from './prisma-indicator-criterion-mapper.js';

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

export class PrismaIndicatorCriterionRepository implements IndicatorCriterionRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async listByInstrument(instrumentId: string): Promise<readonly IndicatorCriterion[]> {
    const rows = await this.dbProvider.get().indicatorCriterion.findMany({
      where: { indicator: { instrumentId } },
      orderBy: [{ indicator: { code: 'asc' } }, { criterion: { order: 'asc' } }],
    });

    return rows.map(mapPrismaIndicatorCriterionRowToDomain);
  }

  async replaceForIndicators(
    input: ReplaceIndicatorCriteriaInput,
  ): Promise<readonly IndicatorCriterion[]> {
    const db = this.dbProvider.get();

    if (input.indicatorIds.length > 0) {
      await db.indicatorCriterion.deleteMany({
        where: {
          indicatorId: { in: [...input.indicatorIds] },
        },
      });
    }

    if (input.links.length > 0) {
      try {
        await db.indicatorCriterion.createMany({
          data: input.links.map((link) => ({
            indicatorId: link.indicatorId,
            criterionId: link.criterionId,
          })),
        });
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          throw new IndicatorAlreadyMappedError(
            'Uno de los criterios ya está asignado a otro indicador.',
          );
        }
        throw error;
      }
    }

    if (input.indicatorIds.length === 0) {
      return [];
    }

    const rows = await db.indicatorCriterion.findMany({
      where: {
        indicatorId: { in: [...input.indicatorIds] },
      },
      orderBy: [{ indicator: { code: 'asc' } }, { criterion: { order: 'asc' } }],
    });

    return rows.map(mapPrismaIndicatorCriterionRowToDomain);
  }
}
