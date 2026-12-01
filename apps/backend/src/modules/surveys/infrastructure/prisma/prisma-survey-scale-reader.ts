import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  SurveyScaleReader,
  SurveyScaleSummary,
} from '../../domain/ports/survey-scale-reader.js';

export class PrismaSurveyScaleReader implements SurveyScaleReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findByCodes(codes: readonly string[]): Promise<readonly SurveyScaleSummary[]> {
    if (codes.length === 0) {
      return [];
    }

    return await this.dbProvider.get().responseScale.findMany({
      where: { code: { in: [...codes] } },
      select: { id: true, code: true, name: true },
    });
  }

  async findByIds(ids: readonly string[]): Promise<readonly SurveyScaleSummary[]> {
    if (ids.length === 0) {
      return [];
    }

    return await this.dbProvider.get().responseScale.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, code: true, name: true },
    });
  }
}
