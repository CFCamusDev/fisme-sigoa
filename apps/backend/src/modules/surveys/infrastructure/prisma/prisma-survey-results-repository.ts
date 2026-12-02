import { surveyResultParametersSnapshotSchema, surveyResultPayloadSchema } from '@sigoa/shared';
import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type { Prisma } from '../../../../shared/prisma/generated/client.js';
import { SurveyResultsAlreadyCalculatedError } from '../../domain/errors/survey-results-already-calculated-error.js';
import type {
  SurveyResultSnapshot,
  SurveyResultsRepository,
} from '../../domain/ports/survey-results-repository.js';

function isUniqueViolation(error: unknown): boolean {
  return !!error && typeof error === 'object' && (error as { code?: string }).code === 'P2002';
}

export class PrismaSurveyResultsRepository implements SurveyResultsRepository {
  constructor(private readonly dbProvider: DbProvider) {}

  async save(snapshot: SurveyResultSnapshot): Promise<void> {
    try {
      await this.dbProvider.get().surveyResult.create({
        data: {
          surveyId: snapshot.surveyId,
          totalRespondents: snapshot.totalRespondents,
          payload: snapshot.payload as unknown as Prisma.InputJsonValue,
          parametersSnapshot: snapshot.parametersSnapshot as unknown as Prisma.InputJsonValue,
          calculatedBy: snapshot.calculatedBy,
          calculatedAt: snapshot.calculatedAt,
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new SurveyResultsAlreadyCalculatedError();
      }
      throw error;
    }
  }

  async findBySurvey(surveyId: string): Promise<SurveyResultSnapshot | null> {
    const row = await this.dbProvider.get().surveyResult.findUnique({ where: { surveyId } });
    if (!row) {
      return null;
    }
    return {
      surveyId: row.surveyId,
      totalRespondents: row.totalRespondents,
      payload: surveyResultPayloadSchema.parse(row.payload),
      parametersSnapshot: surveyResultParametersSnapshotSchema.parse(row.parametersSnapshot),
      calculatedBy: row.calculatedBy,
      calculatedAt: row.calculatedAt,
    };
  }
}
