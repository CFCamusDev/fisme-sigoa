import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  MinutesTemplateReader,
  MinutesTemplateVersionSummary,
} from '../../domain/ports/minutes-template-reader.js';

type VersionRow = {
  id: string;
  number: number;
  template: { code: string; name: string };
};

function toSummary(row: VersionRow): MinutesTemplateVersionSummary {
  return {
    id: row.id,
    number: row.number,
    templateCode: row.template.code,
    templateName: row.template.name,
  };
}

/** Lectura de solo lectura de la versión de plantilla que usa el acta (RN-004). */
export class PrismaMinutesTemplateReader implements MinutesTemplateReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findPublishedByCode(code: string): Promise<MinutesTemplateVersionSummary | null> {
    const row = await this.dbProvider.get().templateVersion.findFirst({
      where: { status: 'PUBLISHED', template: { code } },
      orderBy: { number: 'desc' },
      select: { id: true, number: true, template: { select: { code: true, name: true } } },
    });
    return row ? toSummary(row) : null;
  }

  async findVersionSummary(versionId: string): Promise<MinutesTemplateVersionSummary | null> {
    const row = await this.dbProvider.get().templateVersion.findUnique({
      where: { id: versionId },
      select: { id: true, number: true, template: { select: { code: true, name: true } } },
    });
    return row ? toSummary(row) : null;
  }
}
