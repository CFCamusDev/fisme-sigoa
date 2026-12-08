import type { InstrumentCriterion as PrismaInstrumentCriterionRow } from '../../../../shared/prisma/generated/client.js';
import type { InstrumentCriterion } from '../../domain/entities/instrument-criterion.js';

export function mapPrismaInstrumentCriterionRowToDomain(
  row: PrismaInstrumentCriterionRow,
): InstrumentCriterion {
  return {
    id: row.id,
    instrumentId: row.instrumentId,
    order: row.order,
    description: row.description,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
