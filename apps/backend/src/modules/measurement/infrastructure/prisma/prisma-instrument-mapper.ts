import type { Instrument as PrismaInstrumentRow } from '../../../../shared/prisma/generated/client.js';
import type {
  Instrument,
  InstrumentStatus,
  InstrumentType,
} from '../../domain/entities/instrument.js';

export function mapPrismaInstrumentRowToDomain(row: PrismaInstrumentRow): Instrument {
  return {
    id: row.id,
    courseOfferingId: row.courseOfferingId ?? null,
    exampleCode: row.exampleCode ?? null,
    isExample: row.courseOfferingId === null,
    type: row.type as InstrumentType,
    title: row.title,
    version: row.version,
    status: row.status as InstrumentStatus,
    maxScore: row.maxScore,
    sourceInstrumentId: row.sourceInstrumentId ?? null,
    createdBy: row.createdBy ?? null,
    updatedBy: row.updatedBy ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
