import { DASHBOARD_LIST_MAX_ROWS, dashboardResponseSchema } from '@sigoa/shared';
import { DashboardSemesterNotFoundError } from '../domain/errors/dashboard-semester-not-found-error.js';
import type { DashboardClock } from '../domain/ports/clock.js';
import type { DashboardPermissionChecker } from '../domain/ports/dashboard-permission-checker.js';
import type { DashboardReader } from '../domain/ports/dashboard-reader.js';
import { buildActivityWindow } from '../domain/policies/activity-window.js';
import { showsOwnCourses, showsProgramSections } from '../domain/policies/dashboard-scope.js';
import { participationPercentage } from '../domain/policies/participation.js';
import {
  COURSE_MEASUREMENT_STATUS_ORDER,
  EXECUTION_STATUS_ORDER,
  IMPROVEMENT_ACTION_STATUS_ORDER,
  completeStatusCounts,
} from '../domain/policies/status-counts.js';
import type { GetDashboardCommand, GetDashboardResult } from './get-dashboard.types.js';

export interface GetDashboardDependencies {
  readonly permissionChecker: DashboardPermissionChecker;
  readonly reader: DashboardReader;
  readonly clock: DashboardClock;
}

/**
 * Dashboard general (RF-069, RS-064). Consulta de solo lectura: verifica el permiso y el alcance,
 * agrega y devuelve; no cambia datos, por eso no abre transacción ni audita (D4 del plan).
 */
export class GetDashboardUseCase {
  constructor(private readonly deps: GetDashboardDependencies) {}

  async execute(command: GetDashboardCommand): Promise<GetDashboardResult> {
    const { permissionChecker, reader, clock } = this.deps;
    await permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'reporte.ver',
      scope: 'OWN',
      ...(command.meta ? { meta: command.meta } : {}),
    });
    const scope = await permissionChecker.resolveScope({ actorId: command.actorId });

    const semester = await reader.resolveSemester(command.semester);
    if (command.semester !== undefined && semester === null) {
      throw new DashboardSemesterNotFoundError(command.semester);
    }

    const window = buildActivityWindow(clock.today(), command.upcomingDays);
    const global = showsProgramSections(scope);
    const own = showsOwnCourses(scope);

    const [executions, activities, surveys, attributes, actions, myCourses] = await Promise.all([
      global ? reader.countExecutionsByStatus() : null,
      global ? reader.summarizeActivities({ window, limit: DASHBOARD_LIST_MAX_ROWS }) : null,
      global ? reader.listSurveyParticipation(DASHBOARD_LIST_MAX_ROWS) : null,
      global && semester ? reader.listAttributeAchievement(semester.id) : [],
      reader.countImprovementActionsByStatus(own ? { responsibleUserId: command.actorId } : {}),
      own
        ? reader.summarizeOwnCourses({
            teacherId: command.actorId,
            semesterId: semester?.id ?? null,
          })
        : null,
    ]);

    const result = {
      scope,
      generatedAt: clock.now().toISOString(),
      semester: semester ? { code: semester.code } : null,
      upcomingDays: command.upcomingDays,
      executionsByStatus: executions
        ? completeStatusCounts(EXECUTION_STATUS_ORDER, executions)
        : null,
      activities: activities
        ? {
            overdue: activities.overdue,
            upcoming: activities.upcoming,
            items: [
              ...activities.overdueItems.map((item) => ({ ...item, kind: 'OVERDUE' as const })),
              ...activities.upcomingItems.map((item) => ({ ...item, kind: 'UPCOMING' as const })),
            ].slice(0, DASHBOARD_LIST_MAX_ROWS),
          }
        : null,
      surveyParticipation: surveys
        ? surveys.map((survey) => ({
            ...survey,
            percentage: participationPercentage(survey.invited, survey.answered),
          }))
        : null,
      attributeAchievement: global ? attributes.map((attribute) => ({ ...attribute })) : null,
      improvementActionsByStatus: completeStatusCounts(IMPROVEMENT_ACTION_STATUS_ORDER, actions),
      myCourses: myCourses
        ? {
            offeringCount: myCourses.offeringCount,
            measurementsByStatus: completeStatusCounts(
              COURSE_MEASUREMENT_STATUS_ORDER,
              myCourses.measurementsByStatus,
            ),
          }
        : null,
    };

    // Se parsea antes de devolver: un fallo de serialización no debe llegar al cliente (B3).
    return dashboardResponseSchema.parse(result);
  }
}
