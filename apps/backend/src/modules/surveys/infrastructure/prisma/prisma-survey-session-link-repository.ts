import type { SurveySessionLink as PrismaSurveySessionLinkRow } from '../../../../shared/prisma/generated/client.js';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { SurveySessionLink } from '../../domain/entities/survey-session-link.js';
import type {
  ActivateSessionLinkInput,
  DeactivateSessionLinkInput,
  SurveySessionLinkRepository,
} from '../../domain/ports/survey-session-link-repository.js';

function mapRow(row: PrismaSurveySessionLinkRow): SurveySessionLink {
  return {
    id: row.id,
    surveyId: row.surveyId,
    tokenHash: row.tokenHash,
    enabledAt: row.enabledAt,
    enabledBy: row.enabledBy,
    disabledAt: row.disabledAt,
    disabledBy: row.disabledBy,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export class PrismaSurveySessionLinkRepository implements SurveySessionLinkRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async findBySurvey(surveyId: string): Promise<SurveySessionLink | null> {
    const row = await this.dbProvider.get().surveySessionLink.findUnique({ where: { surveyId } });
    return row ? mapRow(row) : null;
  }

  async listActiveSurveyIds(surveyIds: readonly string[]): Promise<readonly string[]> {
    if (surveyIds.length === 0) {
      return [];
    }
    const rows = await this.dbProvider.get().surveySessionLink.findMany({
      where: { surveyId: { in: [...surveyIds] }, tokenHash: { not: null } },
      select: { surveyId: true },
    });
    return rows.map((row) => row.surveyId);
  }

  async findActiveByTokenHash(tokenHash: string): Promise<SurveySessionLink | null> {
    const row = await this.dbProvider.get().surveySessionLink.findUnique({ where: { tokenHash } });
    return row ? mapRow(row) : null;
  }

  async activate(input: ActivateSessionLinkInput): Promise<SurveySessionLink> {
    const row = await this.dbProvider.get().surveySessionLink.upsert({
      where: { surveyId: input.surveyId },
      create: {
        surveyId: input.surveyId,
        tokenHash: input.tokenHash,
        enabledAt: input.at,
        enabledBy: input.actorId,
      },
      update: {
        tokenHash: input.tokenHash,
        enabledAt: input.at,
        enabledBy: input.actorId,
        disabledAt: null,
        disabledBy: null,
      },
    });
    return mapRow(row);
  }

  async deactivate(input: DeactivateSessionLinkInput): Promise<boolean> {
    const result = await this.dbProvider.get().surveySessionLink.updateMany({
      where: { surveyId: input.surveyId, tokenHash: { not: null } },
      data: { tokenHash: null, disabledAt: input.at, disabledBy: input.actorId },
    });
    return result.count === 1;
  }
}
