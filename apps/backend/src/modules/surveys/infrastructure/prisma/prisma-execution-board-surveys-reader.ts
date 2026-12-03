import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';

/** Maximum of surveys listed in the board (EXECUTION_BOARD_SURVEYS_LIMIT in @sigoa/shared). */
const BOARD_SURVEYS_LIMIT = 50;

type BoardSurveyStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED';

export interface ExecutionBoardSurveyItemRecord {
  readonly id: string;
  readonly title: string;
  readonly status: BoardSurveyStatus;
  readonly answered: number;
  readonly minRequired: number;
  readonly minimumReached: boolean;
}

export interface ExecutionBoardSurveysSummaryRecord {
  readonly total: number;
  readonly byStatus: Readonly<Record<BoardSurveyStatus, number>>;
  readonly responses: number;
  readonly items: readonly ExecutionBoardSurveyItemRecord[];
}

/**
 * Reader of the board section «Encuestas» (RF-031, HU-040). It structurally satisfies the
 * `ExecutionBoardSurveysReader` port of `processes` and is composed in `routes.ts`.
 */
export class PrismaExecutionBoardSurveysReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async summarize(executionId: string): Promise<ExecutionBoardSurveysSummaryRecord> {
    const db = this.dbProvider.get();
    const where = { session: { executions: { some: { processExecutionId: executionId } } } };

    const [grouped, responses, rows] = await Promise.all([
      db.survey.groupBy({ by: ['status'], where, _count: { _all: true } }),
      db.surveyResponse.count({ where: { survey: where } }),
      db.survey.findMany({
        where,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: BOARD_SURVEYS_LIMIT,
        select: {
          id: true,
          title: true,
          status: true,
          minParticipation: true,
          _count: { select: { responses: true } },
        },
      }),
    ]);

    const byStatus: Record<BoardSurveyStatus, number> = { DRAFT: 0, PUBLISHED: 0, CLOSED: 0 };
    for (const row of grouped) {
      byStatus[row.status] = row._count._all;
    }

    return {
      total: byStatus.DRAFT + byStatus.PUBLISHED + byStatus.CLOSED,
      byStatus,
      responses,
      items: rows.map((row) => ({
        id: row.id,
        title: row.title,
        status: row.status,
        answered: row._count.responses,
        minRequired: row.minParticipation,
        minimumReached: row._count.responses >= row.minParticipation,
      })),
    };
  }
}
