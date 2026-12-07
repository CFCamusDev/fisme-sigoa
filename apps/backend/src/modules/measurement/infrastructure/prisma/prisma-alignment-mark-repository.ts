import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { AlignmentMark } from '../../domain/entities/alignment-mark.js';
import type {
  AlignmentMarkRepository,
  ApplyAlignmentMarkChangesInput,
} from '../../domain/ports/alignment-mark-repository.js';
import { mapPrismaAlignmentMarkRowToDomain } from './prisma-alignment-mark-mapper.js';

export class PrismaAlignmentMarkRepository implements AlignmentMarkRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async listByMatrix(matrixId: string): Promise<readonly AlignmentMark[]> {
    const rows = await this.dbProvider.get().alignmentMark.findMany({
      where: { matrixId },
      orderBy: [{ courseId: 'asc' }, { attributeId: 'asc' }],
    });

    return rows.map(mapPrismaAlignmentMarkRowToDomain);
  }

  async applyChanges(input: ApplyAlignmentMarkChangesInput): Promise<void> {
    const db = this.dbProvider.get();

    if (input.toClear.length > 0) {
      await db.alignmentMark.deleteMany({
        where: {
          matrixId: input.matrixId,
          OR: input.toClear.map((item) => ({
            courseId: item.courseId,
            attributeId: item.attributeId,
          })),
        },
      });
    }

    for (const item of input.toSet) {
      await db.alignmentMark.upsert({
        where: {
          matrixId_courseId_attributeId: {
            matrixId: input.matrixId,
            courseId: item.courseId,
            attributeId: item.attributeId,
          },
        },
        create: {
          matrixId: input.matrixId,
          courseId: item.courseId,
          attributeId: item.attributeId,
          mark: item.mark,
          createdBy: input.actorId,
          updatedBy: null,
        },
        update: {
          mark: item.mark,
          updatedBy: input.actorId,
        },
      });
    }
  }
}
