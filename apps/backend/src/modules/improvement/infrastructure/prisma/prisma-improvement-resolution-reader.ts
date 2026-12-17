import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  ImprovementResolutionReader,
  ImprovementResolutionSnapshot,
} from '../../domain/ports/improvement-resolution-reader.js';

export class PrismaImprovementResolutionReader implements ImprovementResolutionReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findByIdForShare(resolutionId: string): Promise<ImprovementResolutionSnapshot | null> {
    const rows = await this.dbProvider.get().$queryRaw<ImprovementResolutionSnapshot[]>`
      SELECT "id", "type"::text AS "type", "status"::text AS "status", "number"
      FROM "resolutions"
      WHERE "id" = ${resolutionId}
      FOR SHARE
    `;
    return rows[0] ?? null;
  }
}
