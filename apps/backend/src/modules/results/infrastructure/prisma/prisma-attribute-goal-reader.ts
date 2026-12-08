import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  AttributeGoal,
  AttributeGoalReader,
} from '../../domain/ports/attribute-goal-reader.js';

export class PrismaAttributeGoalReader implements AttributeGoalReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async listBySemester(semesterId: string): Promise<readonly AttributeGoal[]> {
    const items = await this.dbProvider.get().planAssessmentItem.findMany({
      where: { plan: { semesterId, status: { in: ['APPROVED', 'CLOSED'] } } },
      select: { attributeId: true, measurementType: true, weight: true, target: true },
    });

    const byAttribute = new Map<
      string,
      { direct?: (typeof items)[number]; indirect?: (typeof items)[number] }
    >();
    for (const item of items) {
      const entry = byAttribute.get(item.attributeId) ?? {};
      if (item.measurementType === 'DIRECT') {
        entry.direct = item;
      } else {
        entry.indirect = item;
      }
      byAttribute.set(item.attributeId, entry);
    }

    return [...byAttribute.entries()].map(([attributeId, entry]) => ({
      attributeId,
      weights:
        entry.direct && entry.indirect
          ? { direct: entry.direct.weight, indirect: entry.indirect.weight }
          : null,
      target: entry.direct?.target ?? null,
    }));
  }
}
