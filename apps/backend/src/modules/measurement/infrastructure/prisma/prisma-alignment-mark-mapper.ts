import type { AlignmentMark as PrismaAlignmentMarkRow } from '../../../../shared/prisma/generated/client.js';
import type { AlignmentMark } from '../../domain/entities/alignment-mark.js';

export function mapPrismaAlignmentMarkRowToDomain(row: PrismaAlignmentMarkRow): AlignmentMark {
  return {
    id: row.id,
    matrixId: row.matrixId,
    courseId: row.courseId,
    attributeId: row.attributeId,
    mark: row.mark,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
