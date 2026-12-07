import type { AlignmentMatrix as PrismaAlignmentMatrixRow } from '../../../../shared/prisma/generated/client.js';
import type { AlignmentMatrix } from '../../domain/entities/alignment-matrix.js';
import { InvalidMarkScaleError } from '../../domain/errors/alignment-errors.js';
import { AlignmentMarkScale } from '../../domain/value-objects/alignment-mark-scale.js';

export function mapPrismaAlignmentMatrixRowToDomain(
  row: PrismaAlignmentMatrixRow,
): AlignmentMatrix {
  if (!Array.isArray(row.markScale)) {
    throw new InvalidMarkScaleError(
      `La escala almacenada en la matriz «${row.id}» no tiene un formato de lista válido.`,
    );
  }

  const markScale = AlignmentMarkScale.create(row.markScale as readonly string[]);

  return {
    id: row.id,
    studyPlanId: row.studyPlanId,
    catalogVersionId: row.catalogVersionId,
    markScale,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
