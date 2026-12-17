import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  DashboardActivityRow,
  DashboardActivitySummary,
  DashboardAttributeRow,
  DashboardOwnCourses,
  DashboardReader,
  DashboardSemester,
  DashboardSurveyRow,
} from '../../domain/ports/dashboard-reader.js';
import type { ActivityWindow } from '../../domain/policies/activity-window.js';
import type {
  CourseMeasurementStatus,
  ExecutionStatus,
  ImprovementActionStatus,
  StatusCount,
} from '../../domain/policies/status-counts.js';

function toDate(dateOnly: string): Date {
  return new Date(`${dateOnly}T00:00:00.000Z`);
}

/**
 * Modelo de lectura del dashboard (D2 del plan): consultas agregadas `groupBy`/`count` sobre las
 * tablas de otros módulos, sin importar nada de ellos. Solo lee.
 */
export class PrismaDashboardReader implements DashboardReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async resolveSemester(code: string | undefined): Promise<DashboardSemester | null> {
    const db = this.dbProvider.get();
    if (code !== undefined) {
      return db.semester.findUnique({ where: { code }, select: { id: true, code: true } });
    }
    const withResults = await db.attributeResult.findFirst({
      orderBy: { semester: { startDate: 'desc' } },
      select: { semester: { select: { id: true, code: true } } },
    });
    if (withResults) {
      return withResults.semester;
    }
    return db.semester.findFirst({
      orderBy: { startDate: 'desc' },
      select: { id: true, code: true },
    });
  }

  async countExecutionsByStatus(): Promise<readonly StatusCount<ExecutionStatus>[]> {
    const rows = await this.dbProvider
      .get()
      .processExecution.groupBy({ by: ['status'], _count: { _all: true } });
    return rows.map((row) => ({ status: row.status, count: row._count._all }));
  }

  async summarizeActivities(params: {
    window: ActivityWindow;
    limit: number;
  }): Promise<DashboardActivitySummary> {
    const db = this.dbProvider.get();
    const base = {
      status: { not: 'COMPLETED' as const },
      processExecution: { status: { notIn: ['CLOSED' as const, 'VOIDED' as const] } },
    };
    const overdueWhere = { ...base, endDate: { lt: toDate(params.window.today) } };
    const upcomingWhere = {
      ...base,
      endDate: { gte: toDate(params.window.today), lte: toDate(params.window.until) },
    };
    const select = {
      id: true,
      processExecutionId: true,
      number: true,
      activity: true,
      responsible: true,
      endDate: true,
      processExecution: { select: { name: true } },
    } as const;

    const [overdue, upcoming, overdueRows, upcomingRows] = await Promise.all([
      db.scheduleActivity.count({ where: overdueWhere }),
      db.scheduleActivity.count({ where: upcomingWhere }),
      db.scheduleActivity.findMany({
        where: overdueWhere,
        orderBy: [{ endDate: 'asc' }, { number: 'asc' }],
        take: params.limit,
        select,
      }),
      db.scheduleActivity.findMany({
        where: upcomingWhere,
        orderBy: [{ endDate: 'asc' }, { number: 'asc' }],
        take: params.limit,
        select,
      }),
    ]);

    const toRow = (row: (typeof overdueRows)[number]): DashboardActivityRow => ({
      id: row.id,
      executionId: row.processExecutionId,
      executionName: row.processExecution.name,
      number: row.number,
      activity: row.activity,
      responsible: row.responsible,
      endDate: (row.endDate as Date).toISOString().slice(0, 10),
    });

    return {
      overdue,
      upcoming,
      overdueItems: overdueRows.map(toRow),
      upcomingItems: upcomingRows.map(toRow),
    };
  }

  async listSurveyParticipation(limit: number): Promise<readonly DashboardSurveyRow[]> {
    const db = this.dbProvider.get();
    const surveys = await db.survey.findMany({
      where: { status: { in: ['PUBLISHED', 'CLOSED'] } },
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      take: limit,
      select: { id: true, title: true, status: true },
    });
    if (surveys.length === 0) {
      return [];
    }
    const ids = surveys.map((survey) => survey.id);
    const [invitations, responses] = await Promise.all([
      db.invitation.groupBy({
        by: ['surveyId'],
        where: { surveyId: { in: ids }, status: { not: 'REVOKED' } },
        _count: { _all: true },
      }),
      db.surveyResponse.groupBy({
        by: ['surveyId'],
        where: { surveyId: { in: ids } },
        _count: { _all: true },
      }),
    ]);
    const invitedBy = new Map(invitations.map((row) => [row.surveyId, row._count._all]));
    const answeredBy = new Map(responses.map((row) => [row.surveyId, row._count._all]));
    return surveys.map((survey) => ({
      surveyId: survey.id,
      title: survey.title,
      status: survey.status,
      invited: invitedBy.get(survey.id) ?? 0,
      answered: answeredBy.get(survey.id) ?? 0,
    }));
  }

  async listAttributeAchievement(semesterId: string): Promise<readonly DashboardAttributeRow[]> {
    const rows = await this.dbProvider.get().attributeResult.findMany({
      where: { semesterId },
      orderBy: [{ attributeId: 'asc' }, { version: 'desc' }],
      distinct: ['attributeId'],
      select: {
        attributeId: true,
        combinedAchievement: true,
        target: true,
        meetsTarget: true,
        incomplete: true,
        attribute: { select: { code: true, name: true, order: true } },
      },
    });
    return rows
      .slice()
      .sort((a, b) => a.attribute.order - b.attribute.order)
      .map((row) => ({
        attributeId: row.attributeId,
        code: row.attribute.code,
        name: row.attribute.name,
        combinedAchievement: Number(row.combinedAchievement),
        target: row.target,
        meetsTarget: row.meetsTarget,
        incomplete: row.incomplete,
      }));
  }

  async countImprovementActionsByStatus(filter: {
    responsibleUserId?: string;
  }): Promise<readonly StatusCount<ImprovementActionStatus>[]> {
    const rows = await this.dbProvider.get().improvementAction.groupBy({
      by: ['status'],
      where:
        filter.responsibleUserId !== undefined
          ? { responsibleMember: { userId: filter.responsibleUserId } }
          : {},
      _count: { _all: true },
    });
    return rows.map((row) => ({ status: row.status, count: row._count._all }));
  }

  async summarizeOwnCourses(params: {
    teacherId: string;
    semesterId: string | null;
  }): Promise<DashboardOwnCourses> {
    if (params.semesterId === null) {
      return { offeringCount: 0, measurementsByStatus: [] };
    }
    const db = this.dbProvider.get();
    const offering = { teacherId: params.teacherId, semesterId: params.semesterId };
    const [offeringCount, measurements] = await Promise.all([
      db.courseOffering.count({ where: offering }),
      db.courseMeasurement.groupBy({
        by: ['status'],
        where: { courseOffering: offering },
        _count: { _all: true },
      }),
    ]);
    return {
      offeringCount,
      measurementsByStatus: measurements.map((row): StatusCount<CourseMeasurementStatus> => ({
        status: row.status,
        count: row._count._all,
      })),
    };
  }
}
