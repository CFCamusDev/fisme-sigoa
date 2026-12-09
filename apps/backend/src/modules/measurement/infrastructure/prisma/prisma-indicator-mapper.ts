import type { Indicator as PrismaIndicatorRow } from '../../../../shared/prisma/generated/client.js';
import type { Indicator } from '../../domain/entities/indicator.js';

export function mapPrismaIndicatorRowToDomain(row: PrismaIndicatorRow): Indicator {
  return {
    id: row.id,
    instrumentId: row.instrumentId,
    attributeId: row.attributeId,
    code: row.code,
    calculationMode: row.calculationMode,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
