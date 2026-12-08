import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { Prisma } from '../../../../shared/prisma/generated/client.js';
import type { AttributeResult } from '../../domain/entities/attribute-result.js';
import { ResultsVersionConflictError } from '../../domain/errors/results-errors.js';
import type {
  AttributeResultRepository,
  InsertAttributeResultVersion,
} from '../../domain/ports/attribute-result-repository.js';
import { mapPrismaAttributeResultRowToDomain } from './prisma-attribute-result-mapper.js';

const ATTRIBUTE_SELECT = { select: { code: true, name: true, order: true } } as const;

export class PrismaAttributeResultRepository implements AttributeResultRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async lockSemester(semesterId: string): Promise<void> {
    await this.dbProvider.get().$queryRaw`
      SELECT "id" FROM "semesters" WHERE "id" = ${semesterId} FOR UPDATE
    `;
  }

  async findCurrentVersion(semesterId: string): Promise<number> {
    const aggregate = await this.dbProvider.get().attributeResult.aggregate({
      where: { semesterId },
      _max: { version: true },
    });
    return aggregate._max.version ?? 0;
  }

  async listCurrent(semesterId: string): Promise<readonly AttributeResult[]> {
    const version = await this.findCurrentVersion(semesterId);
    if (version === 0) {
      return [];
    }
    const rows = await this.dbProvider.get().attributeResult.findMany({
      where: { semesterId, version },
      include: { attribute: ATTRIBUTE_SELECT },
      orderBy: [{ attribute: { order: 'asc' } }],
    });
    return rows.map(mapPrismaAttributeResultRowToDomain);
  }

  async insertVersion(input: InsertAttributeResultVersion): Promise<readonly AttributeResult[]> {
    if (input.items.length === 0) {
      return [];
    }

    const db = this.dbProvider.get();
    const previous = await db.attributeResult.findMany({
      where: { semesterId: input.semesterId, version: input.version - 1 },
      select: { id: true, attributeId: true },
    });
    const previousByAttribute = new Map(previous.map((row) => [row.attributeId, row.id]));

    try {
      const rows = await db.attributeResult.createManyAndReturn({
        data: input.items.map((item) => ({
          semesterId: input.semesterId,
          attributeId: item.attributeId,
          version: input.version,
          supersedesId: previousByAttribute.get(item.attributeId) ?? null,
          directAchievement: item.directAchievement,
          indirectAchievement: item.indirectAchievement,
          combinedAchievement: item.combinedAchievement,
          target: item.target,
          meetsTarget: item.meetsTarget,
          incomplete: item.incomplete,
          parametersSnapshot: item.parametersSnapshot as unknown as Prisma.InputJsonValue,
          calculatedBy: input.calculatedBy,
          calculatedAt: input.calculatedAt,
        })),
        include: { attribute: ATTRIBUTE_SELECT },
      });
      return [...rows]
        .sort((a, b) => a.attribute.order - b.attribute.order)
        .map(mapPrismaAttributeResultRowToDomain);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ResultsVersionConflictError(input.version - 1, input.version);
      }
      throw error;
    }
  }
}
