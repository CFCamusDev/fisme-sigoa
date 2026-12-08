import type { InstrumentObservation as PrismaInstrumentObservationRow } from '../../../../shared/prisma/generated/client.js';
import type { InstrumentObservation } from '../../domain/entities/instrument-observation.js';

export function mapPrismaInstrumentObservationRowToDomain(
  row: PrismaInstrumentObservationRow,
): InstrumentObservation {
  return {
    id: row.id,
    instrumentId: row.instrumentId,
    comment: row.comment,
    observedBy: row.observedBy,
    createdAt: row.createdAt,
  };
}
