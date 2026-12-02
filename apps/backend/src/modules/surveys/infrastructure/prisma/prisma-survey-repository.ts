import {
  Prisma,
  type Survey as PrismaSurveyRow,
} from '../../../../shared/prisma/generated/client.js';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { Survey } from '../../domain/entities/survey.js';
import { DuplicateSurveyTitleError } from '../../domain/errors/duplicate-survey-title-error.js';
import type {
  CreateSurveyInput,
  SurveyRepository,
  TransitionSurveyInput,
} from '../../domain/ports/survey-repository.js';
import { mapPrismaSurveyRowToDomain } from './prisma-survey-mapper.js';

function isUniqueViolation(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as { code?: string }).code === 'P2002';
}

export class PrismaSurveyRepository implements SurveyRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async create(input: CreateSurveyInput): Promise<Survey> {
    try {
      const row = await this.dbProvider.get().survey.create({
        data: {
          ...(input.id !== undefined ? { id: input.id } : {}),
          sessionId: input.sessionId,
          title: input.title,
          ...(input.status !== undefined ? { status: input.status } : {}),
          minParticipation: input.minParticipation,
          createdBy: input.createdBy,
          ...(input.createdAt !== undefined
            ? { createdAt: input.createdAt, updatedAt: input.createdAt }
            : {}),
        },
      });
      return mapPrismaSurveyRowToDomain(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new DuplicateSurveyTitleError();
      }
      throw error;
    }
  }

  async findById(id: string): Promise<Survey | null> {
    const row = await this.dbProvider.get().survey.findUnique({
      where: { id },
    });
    return row ? mapPrismaSurveyRowToDomain(row) : null;
  }

  async findByIdForUpdate(id: string): Promise<Survey | null> {
    return this.findByIdWithLock(id, 'UPDATE');
  }

  async findByIdForShare(id: string): Promise<Survey | null> {
    return this.findByIdWithLock(id, 'SHARE');
  }

  private async findByIdWithLock(id: string, mode: 'UPDATE' | 'SHARE'): Promise<Survey | null> {
    const lockClause = mode === 'UPDATE' ? Prisma.raw('FOR UPDATE') : Prisma.raw('FOR SHARE');
    const rows = await this.dbProvider.get().$queryRaw<PrismaSurveyRow[]>`
      SELECT
        "id",
        "sessionId",
        "title",
        "status",
        "minParticipation",
        "publishedAt",
        "publishedBy",
        "closedAt",
        "closedBy",
        "closeReason",
        "createdBy",
        "updatedBy",
        "createdAt",
        "updatedAt"
      FROM "surveys"
      WHERE "id" = ${id}
      ${lockClause}
    `;
    const row = rows[0];
    return row ? mapPrismaSurveyRowToDomain(row) : null;
  }

  async listBySession(sessionId: string): Promise<readonly Survey[]> {
    const rows = await this.dbProvider.get().survey.findMany({
      where: { sessionId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(mapPrismaSurveyRowToDomain);
  }

  async transition(input: TransitionSurveyInput): Promise<Survey | null> {
    const transitionData =
      input.to === 'PUBLISHED'
        ? {
            publishedAt: input.at,
            publishedBy: input.actorId,
          }
        : input.to === 'CLOSED'
          ? {
              closedAt: input.at,
              closedBy: input.actorId,
              closeReason: input.reason ?? null,
            }
          : {};

    const updated = await this.dbProvider.get().survey.updateMany({
      where: {
        id: input.id,
        status: input.from,
      },
      data: {
        status: input.to,
        updatedBy: input.actorId,
        updatedAt: input.at,
        ...transitionData,
      },
    });

    if (updated.count !== 1) {
      return null;
    }

    return await this.findById(input.id);
  }
}
