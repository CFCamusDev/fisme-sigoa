import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  MinutesEvidenceLinkInput,
  MinutesEvidenceRepository,
} from '../../domain/ports/minutes-evidence-repository.js';

export class PrismaMinutesEvidenceRepository implements MinutesEvidenceRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async insertMany(links: readonly MinutesEvidenceLinkInput[]): Promise<void> {
    if (links.length === 0) {
      return;
    }

    await this.dbProvider.get().minutesEvidence.createMany({
      data: links.map((link) => ({
        id: link.id,
        minutesId: link.minutesId,
        evidenceId: link.evidenceId,
        order: link.order,
      })),
    });
  }

  async deleteByMinutesId(minutesId: string): Promise<void> {
    await this.dbProvider.get().minutesEvidence.deleteMany({
      where: { minutesId },
    });
  }
}
