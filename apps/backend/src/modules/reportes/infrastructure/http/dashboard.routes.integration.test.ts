import { dashboardResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createReviewedMeasurementFixture } from '../../../../test/factories/course-measurements.js';
import {
  createImprovementActionFixture,
  createImprovementScenario,
} from '../../../../test/factories/improvement-actions.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import {
  createStakeholderListMemberRow,
  createStakeholderListRow,
} from '../../../../test/factories/stakeholder-lists.js';
import { createTeacherFixture } from '../../../../test/factories/course-offerings.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** «Hoy» en la zona del programa, igual que el reloj del módulo. */
function todayInLima(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function dayOffset(days: number): Date {
  return new Date(new Date(`${todayInLima()}T00:00:00.000Z`).getTime() + days * DAY_MS);
}

describe('GET /dashboard (PostgreSQL real, HU-069, T-069-11)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-dashboard-routes',
  });
  const emailSender = new InMemoryEmailSender();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(unitOfWork);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        env,
        unitOfWork,
        auditLogger: auditServices.auditLogger,
        dbProvider: unitOfWork,
        emailSender,
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const getDashboard = (token: string, query: Record<string, string> = {}) =>
    request(app).get('/dashboard').query(query).set('Authorization', `Bearer ${token}`);

  async function addActivity(
    processExecutionId: string,
    number: number,
    endDate: Date | null,
    status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' = 'PENDING',
  ) {
    await prisma.scheduleActivity.create({
      data: {
        processExecutionId,
        number,
        activity: `Actividad ${number}`,
        responsible: 'Comité de Calidad',
        endDate,
        status,
        actualEndDate: status === 'COMPLETED' ? dayOffset(-1) : null,
        createdBy: 'seed',
      },
    });
  }

  it('returns executions by status and overdue and upcoming activities', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const live = await createSessionFixture(prisma, { executionStatus: 'IN_PROGRESS' });
    const closed = await createSessionFixture(prisma, {
      executionStatus: 'CLOSED',
      startTime: '11:00',
    });
    await addActivity(live.processExecutionId, 1, dayOffset(-5));
    await addActivity(live.processExecutionId, 2, dayOffset(3), 'IN_PROGRESS');
    await addActivity(live.processExecutionId, 3, dayOffset(60));
    await addActivity(live.processExecutionId, 4, dayOffset(-10), 'COMPLETED');
    await addActivity(live.processExecutionId, 5, null);
    await addActivity(closed.processExecutionId, 1, dayOffset(-5));

    const response = await getDashboard(president.token);

    expect(response.status).toBe(200);
    const body = dashboardResponseSchema.parse(response.body);
    expect(body.scope).toBe('GLOBAL');
    expect(body.executionsByStatus).toContainEqual({ status: 'IN_PROGRESS', count: 1 });
    expect(body.executionsByStatus).toContainEqual({ status: 'CLOSED', count: 1 });
    expect(body.activities).toMatchObject({ overdue: 1, upcoming: 1 });
    expect(body.activities?.items.map((item) => [item.number, item.kind])).toEqual([
      [1, 'OVERDUE'],
      [2, 'UPCOMING'],
    ]);
    expect(body.myCourses).toBeNull();
  }, 5_000);

  it('returns the survey participation of the published surveys', async () => {
    const director = await createActor(['PROGRAM_DIRECTOR']);
    const { sessionId } = await createSessionFixture(prisma);
    const survey = await prisma.survey.create({
      data: {
        sessionId,
        title: 'Encuesta de empleadores',
        status: 'PUBLISHED',
        minParticipation: 1,
        publishedAt: new Date(),
        createdBy: 'seed',
      },
    });
    const listId = await createStakeholderListRow(prisma);
    const memberIds: string[] = [];
    for (let index = 0; index < 4; index += 1) {
      const memberId = await createStakeholderListMemberRow(prisma, { listId });
      memberIds.push(memberId);
      await prisma.invitation.create({
        data: {
          surveyId: survey.id,
          listMemberId: memberId,
          tokenHash: `hash-dashboard-${survey.id}-${index}`,
          status: index === 3 ? 'REVOKED' : 'SENT',
          expiresAt: dayOffset(30),
          createdBy: 'seed',
        },
      });
    }
    await prisma.surveyResponse.create({
      data: {
        surveyId: survey.id,
        listMemberId: memberIds[0] as string,
        channel: 'SESSION_LINK',
        declarationAccepted: true,
        submittedAt: new Date(),
      },
    });

    const response = await getDashboard(director.token);

    expect(response.status).toBe(200);
    const body = dashboardResponseSchema.parse(response.body);
    expect(body.surveyParticipation).toEqual([
      expect.objectContaining({
        surveyId: survey.id,
        invited: 3,
        answered: 1,
        percentage: 33.3,
      }),
    ]);
  }, 5_000);

  it('returns the latest attribute achievement against its target', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const first = await prisma.attributeResult.findUniqueOrThrow({
      where: { id: scenario.attributeResultId },
      select: {
        id: true,
        semesterId: true,
        attributeId: true,
        semester: { select: { code: true } },
      },
    });
    await prisma.attributeResult.create({
      data: {
        semesterId: first.semesterId,
        attributeId: first.attributeId,
        version: 2,
        supersedesId: first.id,
        combinedAchievement: 81.25,
        target: 70,
        meetsTarget: true,
        incomplete: false,
        parametersSnapshot: {},
        calculatedBy: 'seed',
        calculatedAt: new Date(),
      },
    });

    const response = await getDashboard(president.token, { semester: first.semester.code });

    expect(response.status).toBe(200);
    const body = dashboardResponseSchema.parse(response.body);
    expect(body.semester).toEqual({ code: first.semester.code });
    expect(body.attributeAchievement).toEqual([
      expect.objectContaining({
        attributeId: first.attributeId,
        combinedAchievement: 81.25,
        target: 70,
        meetsTarget: true,
      }),
    ]);
  }, 5_000);

  it('limits the dashboard to the teacher courses and actions', async () => {
    const teacher = await createActor(['TEACHER']);
    const other = await createTeacherFixture(prisma, { roleCode: null });
    const scenario = await createImprovementScenario(prisma, { memberUserId: teacher.user.id });
    const committee = await prisma.committeeMember.findUniqueOrThrow({
      where: { id: scenario.memberId },
      select: { committeeId: true },
    });
    const otherMember = await prisma.committeeMember.create({
      data: {
        committeeId: committee.committeeId,
        fullName: 'Otro Miembro',
        degree: 'Mg.',
        position: 'MEMBER',
        userId: other.teacherId,
        createdBy: 'seed',
      },
    });
    await createImprovementActionFixture(prisma, scenario, 1);
    await createImprovementActionFixture(prisma, scenario, 2, {
      responsibleMemberId: otherMember.id,
    });
    await createImprovementActionFixture(prisma, scenario, 3, {
      responsibleMemberId: otherMember.id,
    });
    const own = await createReviewedMeasurementFixture(prisma, { teacherId: teacher.user.id });
    await createReviewedMeasurementFixture(prisma, { teacherId: other.teacherId });
    const semester = await prisma.courseOffering.findUniqueOrThrow({
      where: { id: own.courseOfferingId },
      select: { semester: { select: { code: true } } },
    });
    await createSessionFixture(prisma, { executionStatus: 'IN_PROGRESS' });

    const response = await getDashboard(teacher.token, { semester: semester.semester.code });

    expect(response.status).toBe(200);
    const body = dashboardResponseSchema.parse(response.body);
    expect(body.scope).toBe('OWN');
    expect(body.executionsByStatus).toBeNull();
    expect(body.activities).toBeNull();
    expect(body.surveyParticipation).toBeNull();
    expect(body.attributeAchievement).toBeNull();
    expect(body.improvementActionsByStatus).toContainEqual({ status: 'IDENTIFIED', count: 1 });
    expect(body.myCourses).toMatchObject({ offeringCount: 1 });
    expect(body.myCourses?.measurementsByStatus).toContainEqual({ status: 'REVIEWED', count: 1 });
  }, 5_000);

  it('returns 200 with empty sections when there is no data at all', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await getDashboard(president.token);

    expect(response.status).toBe(200);
    const body = dashboardResponseSchema.parse(response.body);
    expect(body.semester).toBeNull();
    expect(body.activities).toEqual({ overdue: 0, upcoming: 0, items: [] });
    expect(body.surveyParticipation).toEqual([]);
    expect(body.attributeAchievement).toEqual([]);
    expect(body.executionsByStatus?.every((row) => row.count === 0)).toBe(true);
  }, 5_000);

  it('returns 404 for an unknown semester', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await getDashboard(president.token, { semester: '2099-II' });

    expect(response.status).toBe(404);
    expect(JSON.stringify(response.body)).not.toMatch(/stack|node_modules/i);
  }, 5_000);

  it('returns 403 without the reporte.ver permission', async () => {
    const actor = await createActor([]);

    const response = await getDashboard(actor.token);

    expect(response.status).toBe(403);
  }, 5_000);

  it('returns 401 without a session', async () => {
    const response = await request(app).get('/dashboard');

    expect(response.status).toBe(401);
  }, 5_000);

  it.each<Record<string, string>>([
    { upcomingDays: '0' },
    { upcomingDays: '91' },
    { upcomingDays: 'abc' },
    { semester: 'x'.repeat(200) },
    { semester: '2026-III' },
    { page: '1' },
  ])(
    'returns 400 for an out of range or unknown query %o',
    async (query) => {
      const president = await createActor(['COMMITTEE_PRESIDENT']);

      const response = await getDashboard(president.token, query);

      expect(response.status).toBe(400);
    },
    5_000,
  );

  it('answers with a large schedule in a single bounded response', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const live = await createSessionFixture(prisma, { executionStatus: 'IN_PROGRESS' });
    await prisma.scheduleActivity.createMany({
      data: Array.from({ length: 500 }, (_, index) => ({
        processExecutionId: live.processExecutionId,
        number: index + 1,
        activity: `Actividad ${index + 1}`,
        responsible: 'Comité de Calidad',
        endDate: dayOffset(index % 2 === 0 ? -(index + 1) : index + 1),
        createdBy: 'seed',
      })),
    });

    const startedAt = Date.now();
    const response = await getDashboard(president.token, { upcomingDays: '90' });

    expect(Date.now() - startedAt).toBeLessThan(4_000);
    expect(response.status).toBe(200);
    const body = dashboardResponseSchema.parse(response.body);
    expect(body.activities?.overdue).toBe(250);
    expect(body.activities?.upcoming).toBe(90 / 2);
    expect(body.activities?.items.length).toBeLessThanOrEqual(10);
  }, 5_000);
});
