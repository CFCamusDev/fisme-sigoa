import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { SurveyResponse } from '../../domain/entities/survey-response.js';
import { AlreadyAnsweredError } from '../../domain/errors/already-answered-error.js';
import type {
  CreateSurveyResponseInput,
  SurveyResponseRepository,
} from '../../domain/ports/survey-response-repository.js';
import { mapPrismaSurveyResponseRowToDomain } from './prisma-survey-response-mapper.js';

function isUniqueViolation(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as { code?: string }).code === 'P2002';
}

export class PrismaSurveyResponseRepository implements SurveyResponseRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async create(input: CreateSurveyResponseInput): Promise<SurveyResponse> {
    try {
      const row = await this.dbProvider.get().surveyResponse.create({
        data: {
          ...(input.id !== undefined ? { id: input.id } : {}),
          surveyId: input.surveyId,
          listMemberId: input.listMemberId,
          channel: input.channel,
          invitationId: input.invitationId ?? null,
          respondentName: input.respondentName ?? null,
          respondentPosition: input.respondentPosition ?? null,
          declarationAccepted: input.declarationAccepted,
          submittedAt: input.submittedAt,
        },
      });
      return mapPrismaSurveyResponseRowToDomain(row);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AlreadyAnsweredError();
      }
      throw error;
    }
  }

  async findByMember(surveyId: string, listMemberId: string): Promise<SurveyResponse | null> {
    const row = await this.dbProvider.get().surveyResponse.findUnique({
      where: {
        surveyId_listMemberId: {
          surveyId,
          listMemberId,
        },
      },
    });
    return row ? mapPrismaSurveyResponseRowToDomain(row) : null;
  }

  async countBySurvey(surveyId: string): Promise<number> {
    return this.dbProvider.get().surveyResponse.count({
      where: { surveyId },
    });
  }
}
