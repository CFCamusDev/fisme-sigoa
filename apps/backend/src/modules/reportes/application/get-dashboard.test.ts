import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import { DashboardSemesterNotFoundError } from '../domain/errors/dashboard-semester-not-found-error.js';
import type { DashboardClock } from '../domain/ports/clock.js';
import type { DashboardPermissionChecker } from '../domain/ports/dashboard-permission-checker.js';
import type { DashboardReader } from '../domain/ports/dashboard-reader.js';
import { GetDashboardUseCase } from './get-dashboard.js';

const SEMESTER = { id: 'sem-1', code: '2026-II' };

function build(scope: 'GLOBAL' | 'OWN' = 'GLOBAL') {
  const permissionChecker = mock<DashboardPermissionChecker>();
  const reader = mock<DashboardReader>();
  const clock: DashboardClock = {
    now: () => new Date('2026-12-10T15:00:00.000Z'),
    today: () => '2026-12-10',
  };
  permissionChecker.assertAllowed.mockResolvedValue(undefined);
  permissionChecker.resolveScope.mockResolvedValue(scope);
  reader.resolveSemester.mockResolvedValue(SEMESTER);
  reader.countExecutionsByStatus.mockResolvedValue([{ status: 'IN_PROGRESS', count: 2 }]);
  reader.summarizeActivities.mockResolvedValue({
    overdue: 3,
    upcoming: 1,
    overdueItems: [
      {
        id: 'a1',
        executionId: 'e1',
        executionName: 'Medición anual',
        number: 1,
        activity: 'Aplicar encuesta',
        responsible: 'Comité',
        endDate: '2026-12-01',
      },
    ],
    upcomingItems: [
      {
        id: 'a2',
        executionId: 'e1',
        executionName: 'Medición anual',
        number: 2,
        activity: 'Cerrar acta',
        responsible: 'Comité',
        endDate: '2026-12-15',
      },
    ],
  });
  reader.listSurveyParticipation.mockResolvedValue([
    { surveyId: 's1', title: 'Encuesta', status: 'PUBLISHED', invited: 4, answered: 1 },
  ]);
  reader.listAttributeAchievement.mockResolvedValue([
    {
      attributeId: 'g1',
      code: 'AG-C01',
      name: 'Conocimientos',
      combinedAchievement: 72.5,
      target: 70,
      meetsTarget: true,
      incomplete: false,
    },
  ]);
  reader.countImprovementActionsByStatus.mockResolvedValue([{ status: 'IDENTIFIED', count: 3 }]);
  reader.summarizeOwnCourses.mockResolvedValue({
    offeringCount: 2,
    measurementsByStatus: [{ status: 'SENT', count: 1 }],
  });
  const useCase = new GetDashboardUseCase({ permissionChecker, reader, clock });
  return { useCase, permissionChecker, reader };
}

describe('GetDashboardUseCase (HU-069)', () => {
  it('returns executions by status and overdue and upcoming activities', async () => {
    const { useCase, reader } = build();

    const result = await useCase.execute({ actorId: 'u1', upcomingDays: 14 });

    expect(result.scope).toBe('GLOBAL');
    expect(result.semester).toEqual({ code: '2026-II' });
    expect(result.executionsByStatus).toEqual([
      { status: 'PLANNED', count: 0 },
      { status: 'IN_PROGRESS', count: 2 },
      { status: 'CONSOLIDATING', count: 0 },
      { status: 'PENDING_APPROVAL', count: 0 },
      { status: 'CLOSED', count: 0 },
      { status: 'VOIDED', count: 0 },
    ]);
    expect(result.activities).toMatchObject({ overdue: 3, upcoming: 1 });
    expect(result.activities?.items.map((item) => [item.number, item.kind])).toEqual([
      [1, 'OVERDUE'],
      [2, 'UPCOMING'],
    ]);
    expect(reader.summarizeActivities).toHaveBeenCalledWith({
      window: { today: '2026-12-10', until: '2026-12-24' },
      limit: 10,
    });
    expect(result.surveyParticipation).toEqual([
      expect.objectContaining({ surveyId: 's1', percentage: 25 }),
    ]);
    expect(result.myCourses).toBeNull();
  });

  it('returns the combined achievement and target of each attribute', async () => {
    const { useCase, reader } = build();

    const result = await useCase.execute({ actorId: 'u1', semester: '2026-II', upcomingDays: 14 });

    expect(reader.resolveSemester).toHaveBeenCalledWith('2026-II');
    expect(reader.listAttributeAchievement).toHaveBeenCalledWith('sem-1');
    expect(result.attributeAchievement).toEqual([
      expect.objectContaining({ code: 'AG-C01', combinedAchievement: 72.5, target: 70 }),
    ]);
  });

  it('limits the dashboard to own courses and actions for an own scope', async () => {
    const { useCase, reader } = build('OWN');

    const result = await useCase.execute({ actorId: 'teacher-1', upcomingDays: 14 });

    expect(result.scope).toBe('OWN');
    expect(result.executionsByStatus).toBeNull();
    expect(result.activities).toBeNull();
    expect(result.surveyParticipation).toBeNull();
    expect(result.attributeAchievement).toBeNull();
    expect(result.myCourses).toEqual({
      offeringCount: 2,
      measurementsByStatus: [
        { status: 'IN_PROGRESS', count: 0 },
        { status: 'SENT', count: 1 },
        { status: 'REVIEWED', count: 0 },
      ],
    });
    expect(reader.countImprovementActionsByStatus).toHaveBeenCalledWith({
      responsibleUserId: 'teacher-1',
    });
    expect(reader.summarizeOwnCourses).toHaveBeenCalledWith({
      teacherId: 'teacher-1',
      semesterId: 'sem-1',
    });
    expect(reader.countExecutionsByStatus).not.toHaveBeenCalled();
    expect(reader.summarizeActivities).not.toHaveBeenCalled();
    expect(reader.listSurveyParticipation).not.toHaveBeenCalled();
    expect(reader.listAttributeAchievement).not.toHaveBeenCalled();
  });

  it('counts every action for the global scope', async () => {
    const { useCase, reader } = build();

    await useCase.execute({ actorId: 'u1', upcomingDays: 14 });

    expect(reader.countImprovementActionsByStatus).toHaveBeenCalledWith({});
    expect(reader.summarizeOwnCourses).not.toHaveBeenCalled();
  });

  it('denies access without reporte.ver and reads nothing', async () => {
    const { useCase, permissionChecker, reader } = build();
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('No tienes permiso.'));

    await expect(useCase.execute({ actorId: 'u1', upcomingDays: 14 })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    expect(permissionChecker.resolveScope).not.toHaveBeenCalled();
    expect(reader.resolveSemester).not.toHaveBeenCalled();
    expect(reader.countExecutionsByStatus).not.toHaveBeenCalled();
  });

  it('returns empty sections when no semester has results', async () => {
    const { useCase, reader } = build();
    reader.resolveSemester.mockResolvedValue(null);
    reader.countExecutionsByStatus.mockResolvedValue([]);
    reader.summarizeActivities.mockResolvedValue({
      overdue: 0,
      upcoming: 0,
      overdueItems: [],
      upcomingItems: [],
    });
    reader.listSurveyParticipation.mockResolvedValue([]);
    reader.countImprovementActionsByStatus.mockResolvedValue([]);

    const result = await useCase.execute({ actorId: 'u1', upcomingDays: 14 });

    expect(result.semester).toBeNull();
    expect(result.attributeAchievement).toEqual([]);
    expect(result.surveyParticipation).toEqual([]);
    expect(result.activities).toEqual({ overdue: 0, upcoming: 0, items: [] });
    expect(reader.listAttributeAchievement).not.toHaveBeenCalled();
  });

  it('rejects an unknown semester with a typed error', async () => {
    const { useCase, reader } = build();
    reader.resolveSemester.mockResolvedValue(null);

    await expect(
      useCase.execute({ actorId: 'u1', semester: '2030-I', upcomingDays: 14 }),
    ).rejects.toBeInstanceOf(DashboardSemesterNotFoundError);
    expect(reader.countExecutionsByStatus).not.toHaveBeenCalled();
  });

  it('keeps at most ten activities, overdue first', async () => {
    const { useCase, reader } = build();
    const row = (number: number, endDate: string) => ({
      id: `a${number}`,
      executionId: 'e1',
      executionName: 'Medición anual',
      number,
      activity: 'Actividad',
      responsible: 'Comité',
      endDate,
    });
    reader.summarizeActivities.mockResolvedValue({
      overdue: 8,
      upcoming: 8,
      overdueItems: Array.from({ length: 8 }, (_, i) => row(i + 1, '2026-12-01')),
      upcomingItems: Array.from({ length: 8 }, (_, i) => row(i + 20, '2026-12-12')),
    });

    const result = await useCase.execute({ actorId: 'u1', upcomingDays: 14 });

    expect(result.activities?.items).toHaveLength(10);
    expect(result.activities?.items.filter((item) => item.kind === 'OVERDUE')).toHaveLength(8);
    expect(result.activities).toMatchObject({ overdue: 8, upcoming: 8 });
  });
});
