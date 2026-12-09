import { annex11ResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import {
  createMeasurementScenarioFixture,
  createReviewedMeasurementFixture,
} from '../../../../test/factories/course-measurements.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /measurements/:id/annex-11 (PostgreSQL real, HU-060, T-060-15)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-measurement-annex-11',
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

  async function createActor(role: 'TEACHER' | 'COMMITTEE_PRESIDENT' | null) {
    return createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: role ? [role] : [],
    });
  }

  it('returns the processing of a reviewed measurement', async () => {
    const teacher = await createActor('TEACHER');
    const fixture = await createReviewedMeasurementFixture(prisma, {
      teacherId: teacher.user.id,
    });

    const response = await request(app)
      .get(`/measurements/${fixture.measurementId}/annex-11`)
      .set('Authorization', teacher.authHeader);

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toContain('no-store');
    const parsed = annex11ResponseSchema.parse(response.body);
    expect(parsed.indicators).toEqual([
      {
        indicatorId: fixture.indicatorId,
        code: 'ID01',
        achievedCount: 15,
        notAchievedCount: 5,
        evaluatedCount: 20,
        percentage: 75,
      },
    ]);
    expect(parsed).toMatchObject({ threshold: 14, goal: 70, indirect: null });
    expect(parsed.students).toHaveLength(20);
    expect(parsed.general.teacherName).toBeTruthy();

    const stored = await prisma.indicatorResult.findMany({
      where: { measurementId: fixture.measurementId },
    });
    expect(stored).toHaveLength(1);
    const audits = await prisma.auditLog.findMany({
      where: { entity: 'IndicatorResult', entityId: fixture.measurementId },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ action: 'CREATE', actor: teacher.user.id });
  }, 5_000);

  it('leaves the students not evaluated out of the total', async () => {
    const teacher = await createActor('TEACHER');
    const fixture = await createReviewedMeasurementFixture(prisma, {
      teacherId: teacher.user.id,
      evaluated: 4,
      achieved: 3,
      notEvaluated: 2,
    });

    const response = await request(app)
      .get(`/measurements/${fixture.measurementId}/annex-11`)
      .set('Authorization', teacher.authHeader);

    expect(response.status).toBe(200);
    const parsed = annex11ResponseSchema.parse(response.body);
    expect(parsed.indicators[0]).toMatchObject({ evaluatedCount: 4, percentage: 75 });
    expect(parsed.students).toHaveLength(6);
    expect(parsed.students.filter((student) => student.status === 'NOT_EVALUATED')).toHaveLength(2);
  }, 5_000);

  it('keeps the stored result and audits the creation only once', async () => {
    const teacher = await createActor('TEACHER');
    const fixture = await createReviewedMeasurementFixture(prisma, {
      teacherId: teacher.user.id,
      evaluated: 4,
      achieved: 2,
    });

    const first = await request(app)
      .get(`/measurements/${fixture.measurementId}/annex-11`)
      .set('Authorization', teacher.authHeader);
    const second = await request(app)
      .get(`/measurements/${fixture.measurementId}/annex-11`)
      .set('Authorization', teacher.authHeader);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(
      await prisma.auditLog.count({
        where: { entity: 'IndicatorResult', entityId: fixture.measurementId },
      }),
    ).toBe(1);
  }, 5_000);

  it('accepts incomplete but valid data: nobody evaluated and no teacher assigned', async () => {
    const teacher = await createActor('TEACHER');
    const president = await createActor('COMMITTEE_PRESIDENT');
    const fixture = await createReviewedMeasurementFixture(prisma, {
      teacherId: teacher.user.id,
      evaluated: 0,
      achieved: 0,
      notEvaluated: 2,
    });
    await prisma.courseOffering.update({
      where: { id: fixture.courseOfferingId },
      data: { teacherId: null },
    });

    const response = await request(app)
      .get(`/measurements/${fixture.measurementId}/annex-11`)
      .set('Authorization', president.authHeader);

    expect(response.status).toBe(200);
    const parsed = annex11ResponseSchema.parse(response.body);
    expect(parsed.indicators[0]).toMatchObject({ evaluatedCount: 0, percentage: null });
    expect(parsed.general.teacherName).toBeNull();
  }, 5_000);

  it('returns 400 for an oversized id or an unknown query parameter', async () => {
    const teacher = await createActor('TEACHER');
    const fixture = await createReviewedMeasurementFixture(prisma, {
      teacherId: teacher.user.id,
      evaluated: 1,
      achieved: 1,
    });

    const longId = await request(app)
      .get(`/measurements/${'x'.repeat(65)}/annex-11`)
      .set('Authorization', teacher.authHeader);
    const withQuery = await request(app)
      .get(`/measurements/${fixture.measurementId}/annex-11?format=pdf`)
      .set('Authorization', teacher.authHeader);

    expect(longId.status).toBe(400);
    expect(withQuery.status).toBe(400);
  }, 5_000);

  it('returns 403 without the permission or for a course that is not the teacher own', async () => {
    const teacher = await createActor('TEACHER');
    const otherTeacher = await createActor('TEACHER');
    const outsider = await createActor(null);
    const fixture = await createReviewedMeasurementFixture(prisma, {
      teacherId: teacher.user.id,
      evaluated: 1,
      achieved: 1,
    });

    const noPermission = await request(app)
      .get(`/measurements/${fixture.measurementId}/annex-11`)
      .set('Authorization', outsider.authHeader);
    const notOwner = await request(app)
      .get(`/measurements/${fixture.measurementId}/annex-11`)
      .set('Authorization', otherTeacher.authHeader);

    expect(noPermission.status).toBe(403);
    expect(notOwner.status).toBe(403);
    expect(await prisma.indicatorResult.count()).toBe(0);
  }, 5_000);

  it('returns 404 for an unknown measurement and 409 when it is not reviewed yet', async () => {
    const teacher = await createActor('TEACHER');
    const president = await createActor('COMMITTEE_PRESIDENT');
    const inProgress = await createMeasurementScenarioFixture(prisma, {
      teacherId: teacher.user.id,
    });

    const unknown = await request(app)
      .get('/measurements/unknown-measurement/annex-11')
      .set('Authorization', president.authHeader);
    const early = await request(app)
      .get(`/measurements/${inProgress.measurement.id}/annex-11`)
      .set('Authorization', teacher.authHeader);

    expect(unknown.status).toBe(404);
    expect(early.status).toBe(409);
    expect(await prisma.indicatorResult.count()).toBe(0);
  }, 5_000);
});
