import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { Indicator } from '../../domain/entities/indicator.js';
import { IndicatorAlreadyMappedError } from '../../domain/errors/indicator-errors.js';
import type {
  ApplyIndicatorChangesInput,
  IndicatorRepository,
} from '../../domain/ports/indicator-repository.js';
import { mapPrismaIndicatorRowToDomain } from './prisma-indicator-mapper.js';

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

export class PrismaIndicatorRepository implements IndicatorRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async listByInstrument(instrumentId: string): Promise<readonly Indicator[]> {
    const rows = await this.dbProvider.get().indicator.findMany({
      where: { instrumentId },
      orderBy: { code: 'asc' },
    });

    return rows.map(mapPrismaIndicatorRowToDomain);
  }

  async applyChanges(input: ApplyIndicatorChangesInput): Promise<readonly Indicator[]> {
    const db = this.dbProvider.get();

    if (input.deleteIds.length > 0) {
      await db.indicator.deleteMany({
        where: {
          instrumentId: input.instrumentId,
          id: { in: [...input.deleteIds] },
        },
      });
    }

    if (input.upserts.length > 0) {
      const existingRows = await db.indicator.findMany({
        where: {
          instrumentId: input.instrumentId,
          id: { in: input.upserts.map((item) => item.id) },
        },
        select: { id: true },
      });
      const existingIds = new Set(existingRows.map((row) => row.id));

      try {
        for (const item of input.upserts) {
          if (existingIds.has(item.id)) {
            await db.indicator.update({
              where: { id: item.id },
              data: {
                code: item.code,
                attributeId: item.attributeId,
                calculationMode: item.calculationMode,
              },
            });
          } else {
            await db.indicator.create({
              data: {
                id: item.id,
                instrumentId: input.instrumentId,
                code: item.code,
                attributeId: item.attributeId,
                calculationMode: item.calculationMode,
              },
            });
          }
        }
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          throw new IndicatorAlreadyMappedError(
            'Ya existe un indicador con el mismo código en este instrumento.',
          );
        }
        throw error;
      }
    }

    return this.listByInstrument(input.instrumentId);
  }
}
