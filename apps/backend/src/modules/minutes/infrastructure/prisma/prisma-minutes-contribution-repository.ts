import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { MinutesContribution } from '../../domain/entities/minutes-contribution.js';
import type { MinutesContributionRepository } from '../../domain/ports/minutes-contribution-repository.js';

export class PrismaMinutesContributionRepository implements MinutesContributionRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async createMany(contributions: readonly MinutesContribution[]): Promise<void> {
    if (contributions.length === 0) {
      return;
    }
    await this.dbProvider.get().minutesContribution.createMany({
      data: contributions.map((contribution) => ({
        id: contribution.id,
        minutesId: contribution.minutesId,
        kind: contribution.kind,
        code: contribution.code,
        heading: contribution.heading,
        text: contribution.text,
        order: contribution.order,
        createdBy: contribution.createdBy,
        createdAt: contribution.createdAt,
      })),
    });
  }

  async replaceAll(
    minutesId: string,
    contributions: readonly MinutesContribution[],
    updatedBy: string,
  ): Promise<void> {
    const db = this.dbProvider.get();
    await db.minutesContribution.deleteMany({ where: { minutesId } });
    if (contributions.length === 0) {
      return;
    }
    await db.minutesContribution.createMany({
      data: contributions.map((contribution) => ({
        id: contribution.id,
        minutesId,
        kind: contribution.kind,
        code: contribution.code,
        heading: contribution.heading,
        text: contribution.text,
        order: contribution.order,
        createdBy: contribution.createdBy,
        updatedBy,
        createdAt: contribution.createdAt,
      })),
    });
  }

  async listByMinutesId(minutesId: string): Promise<readonly MinutesContribution[]> {
    const rows = await this.dbProvider.get().minutesContribution.findMany({
      where: { minutesId },
      orderBy: { order: 'asc' },
    });
    return rows.map((row) =>
      MinutesContribution.restore({
        id: row.id,
        minutesId: row.minutesId,
        kind: row.kind,
        code: row.code,
        heading: row.heading,
        text: row.text,
        order: row.order,
        createdBy: row.createdBy,
        createdAt: row.createdAt,
      }),
    );
  }
}
