import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  SessionDocumentStatusReader,
  SessionDocumentStatuses,
} from '../../domain/ports/session-document-status-reader.js';
import type {
  SessionMinutesStatus,
  SessionSurveyStatus,
} from '../../domain/policies/session-document-status.js';

/** Lector de estados de encuestas y actas por lote de sesiones (HU-092): 2 consultas, sin N+1. */
export class PrismaSessionDocumentStatusReader implements SessionDocumentStatusReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async findBySessionIds(
    sessionIds: readonly string[],
  ): Promise<Map<string, SessionDocumentStatuses>> {
    const surveys = new Map<string, SessionSurveyStatus[]>();
    const minutes = new Map<string, SessionMinutesStatus[]>();
    const result = new Map<string, SessionDocumentStatuses>();
    if (sessionIds.length === 0) {
      return result;
    }

    const db = this.dbProvider.get();
    const [surveyRows, minutesRows] = await Promise.all([
      db.survey.findMany({
        where: { sessionId: { in: [...sessionIds] } },
        select: { sessionId: true, status: true },
      }),
      db.minutes.findMany({
        where: { sessionId: { in: [...sessionIds] } },
        select: { sessionId: true, status: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    ]);

    for (const row of surveyRows) {
      surveys.set(row.sessionId, [...(surveys.get(row.sessionId) ?? []), row.status]);
    }
    for (const row of minutesRows) {
      minutes.set(row.sessionId, [...(minutes.get(row.sessionId) ?? []), row.status]);
    }
    for (const sessionId of sessionIds) {
      result.set(sessionId, {
        surveyStatuses: surveys.get(sessionId) ?? [],
        minutesStatusesNewestFirst: minutes.get(sessionId) ?? [],
      });
    }
    return result;
  }
}
