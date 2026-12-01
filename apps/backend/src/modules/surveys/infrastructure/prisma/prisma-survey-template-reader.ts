import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  SurveyTemplateReader,
  SurveyTemplateVersionSummary,
} from '../../domain/ports/survey-template-reader.js';

export class PrismaSurveyTemplateReader implements SurveyTemplateReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findPublishedVersions(
    codes: readonly string[],
  ): Promise<readonly SurveyTemplateVersionSummary[]> {
    if (codes.length === 0) {
      return [];
    }

    const rows = await this.dbProvider.get().templateVersion.findMany({
      where: {
        status: 'PUBLISHED',
        template: { code: { in: [...codes] } },
      },
      orderBy: { number: 'desc' },
      select: {
        id: true,
        template: { select: { code: true } },
      },
    });

    const seenCodes = new Set<string>();
    const result: SurveyTemplateVersionSummary[] = [];

    for (const row of rows) {
      if (!seenCodes.has(row.template.code)) {
        seenCodes.add(row.template.code);
        result.push({ code: row.template.code, versionId: row.id });
      }
    }

    return result;
  }
}
