import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { ImprovementReferenceReader } from '../../domain/ports/improvement-reference-reader.js';

export class PrismaImprovementReferenceReader implements ImprovementReferenceReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findAttributeIds(programId: string, ids: readonly string[]): Promise<string[]> {
    const rows = await this.dbProvider.get().graduateAttribute.findMany({
      where: { id: { in: [...ids] }, version: { programId } },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async findObjectiveIds(programId: string, ids: readonly string[]): Promise<string[]> {
    const rows = await this.dbProvider.get().educationalObjective.findMany({
      where: { id: { in: [...ids] }, version: { programId } },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async isResponsibleInForce(programId: string, memberId: string, on: Date): Promise<boolean> {
    const member = await this.dbProvider.get().committeeMember.findFirst({
      where: {
        id: memberId,
        committee: { programId, periodStart: { lte: on }, periodEnd: { gte: on } },
      },
      select: { id: true },
    });
    return member !== null;
  }
}
