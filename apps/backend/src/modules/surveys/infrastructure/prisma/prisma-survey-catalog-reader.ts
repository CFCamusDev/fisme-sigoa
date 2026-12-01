import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  SurveyCatalogItemSummary,
  SurveyCatalogReader,
} from '../../domain/ports/survey-catalog-reader.js';

export class PrismaSurveyCatalogReader implements SurveyCatalogReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async listObjectives(versionId: string): Promise<readonly SurveyCatalogItemSummary[]> {
    return await this.dbProvider.get().educationalObjective.findMany({
      where: { versionId },
      orderBy: { order: 'asc' },
      select: { id: true, code: true, statement: true },
    });
  }

  async listAttributes(versionId: string): Promise<readonly SurveyCatalogItemSummary[]> {
    return await this.dbProvider.get().graduateAttribute.findMany({
      where: { versionId },
      orderBy: { order: 'asc' },
      select: { id: true, code: true, statement: true },
    });
  }

  async findItems(params: {
    readonly objectiveIds: readonly string[];
    readonly attributeIds: readonly string[];
  }): Promise<readonly SurveyCatalogItemSummary[]> {
    const db = this.dbProvider.get();

    const [objectives, attributes] = await Promise.all([
      params.objectiveIds.length > 0
        ? db.educationalObjective.findMany({
            where: { id: { in: [...params.objectiveIds] } },
            select: { id: true, code: true, statement: true },
          })
        : Promise.resolve([]),
      params.attributeIds.length > 0
        ? db.graduateAttribute.findMany({
            where: { id: { in: [...params.attributeIds] } },
            select: { id: true, code: true, statement: true },
          })
        : Promise.resolve([]),
    ]);

    return [...objectives, ...attributes];
  }
}
