import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  SurveySessionReader,
  SurveySessionSummary,
} from '../../domain/ports/survey-session-reader.js';

export class PrismaSurveySessionReader implements SurveySessionReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findById(id: string): Promise<SurveySessionSummary | null> {
    const row = await this.dbProvider.get().session.findUnique({
      where: { id },
      select: {
        id: true,
        sessionDate: true,
        executions: {
          select: { processExecutionId: true },
          orderBy: { processExecutionId: 'asc' },
        },
      },
    });

    if (!row) {
      return null;
    }

    return {
      id: row.id,
      sessionDate: row.sessionDate.toISOString().slice(0, 10),
      executionIds: row.executions.map((execution) => execution.processExecutionId),
    };
  }
}
