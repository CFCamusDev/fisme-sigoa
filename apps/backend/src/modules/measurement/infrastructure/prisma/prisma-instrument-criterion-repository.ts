import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { InstrumentCriterion } from '../../domain/entities/instrument-criterion.js';
import type {
  ApplyInstrumentCriterionChangesInput,
  InstrumentCriterionRepository,
} from '../../domain/ports/instrument-criterion-repository.js';
import { mapPrismaInstrumentCriterionRowToDomain } from './prisma-instrument-criterion-mapper.js';

const TEMP_ORDER_OFFSET = 10_000;

export class PrismaInstrumentCriterionRepository implements InstrumentCriterionRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async listByInstrument(instrumentId: string): Promise<readonly InstrumentCriterion[]> {
    const rows = await this.dbProvider.get().instrumentCriterion.findMany({
      where: { instrumentId },
      orderBy: { order: 'asc' },
    });

    return rows.map(mapPrismaInstrumentCriterionRowToDomain);
  }

  async applyChanges(
    input: ApplyInstrumentCriterionChangesInput,
  ): Promise<readonly InstrumentCriterion[]> {
    const db = this.dbProvider.get();

    if (input.deleteIds.length > 0) {
      await db.instrumentCriterion.deleteMany({
        where: {
          instrumentId: input.instrumentId,
          id: { in: [...input.deleteIds] },
        },
      });
    }

    if (input.upserts.length > 0) {
      const existingRows = await db.instrumentCriterion.findMany({
        where: {
          instrumentId: input.instrumentId,
          id: { in: input.upserts.map((item) => item.id) },
        },
        select: { id: true },
      });
      const existingIds = new Set(existingRows.map((row) => row.id));

      // Desplaza temporalmente el orden de los existentes para evitar colisiones con @@unique([instrumentId, order]).
      let tempIndex = 1;
      for (const item of input.upserts) {
        if (existingIds.has(item.id)) {
          await db.instrumentCriterion.update({
            where: { id: item.id },
            data: { order: TEMP_ORDER_OFFSET + tempIndex },
          });
          tempIndex += 1;
        }
      }

      for (const item of input.upserts) {
        if (existingIds.has(item.id)) {
          await db.instrumentCriterion.update({
            where: { id: item.id },
            data: {
              order: item.order,
              description: item.description,
            },
          });
        } else {
          await db.instrumentCriterion.create({
            data: {
              id: item.id,
              instrumentId: input.instrumentId,
              order: item.order,
              description: item.description,
            },
          });
        }
      }
    }

    return this.listByInstrument(input.instrumentId);
  }
}
