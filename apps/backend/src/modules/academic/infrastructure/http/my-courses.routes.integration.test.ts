import { myCoursesResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { createSemesterFixture } from '../../../../test/factories/semesters.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /my-courses (PostgreSQL real, HU-051, T-051-20)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-my-courses-http',
  });

  const emailSender = new InMemoryEmailSender();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        unitOfWork: uow,
        auditLogger: auditServices.auditLogger,
        dbProvider: uow,
        env,
        emailSender,
      });
    },
  });

  beforeEach(async () => {
    emailSender.clear();
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  it('returns the course assigned to the teacher and does not return it to another teacher', async () => {
    const teacher1 = await createActor(['TEACHER']);
    const teacher2 = await createActor(['TEACHER']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-co-http-mine',
    });
    const { courseId } = await createCourseFixture(prisma, {
      studyPlanId,
      code: 'SI-301',
      name: 'Gobierno de TI',
    });
    const { semesterId } = await createSemesterFixture(prisma, { code: '2026-II' });

    await createCourseOfferingFixture(prisma, {
      courseId,
      semesterId,
      group: 'A',
      teacherId: teacher1.user.id,
    });

    const res1 = await request(app)
      .get('/my-courses')
      .set('Authorization', `Bearer ${teacher1.token}`);

    expect(res1.status).toBe(200);
    expect(res1.headers['cache-control']).toBe('no-store');
    const body1 = myCoursesResponseSchema.parse(res1.body);
    expect(body1.total).toBe(1);
    expect(body1.items[0]?.course.name).toBe('Gobierno de TI');
    expect(body1.items[0]?.semester.code).toBe('2026-II');

    const res2 = await request(app)
      .get('/my-courses')
      .set('Authorization', `Bearer ${teacher2.token}`);

    expect(res2.status).toBe(200);
    const body2 = myCoursesResponseSchema.parse(res2.body);
    expect(body2.total).toBe(0);
    expect(body2.items).toEqual([]);
  }, 5_000);

  it('returns only courses assigned to the president himself (GLOBAL scope)', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const teacher = await createActor(['TEACHER']);
    const { courseId } = await createCourseFixture(prisma);
    const { semesterId } = await createSemesterFixture(prisma);

    await createCourseOfferingFixture(prisma, {
      courseId,
      semesterId,
      group: 'A',
      teacherId: teacher.user.id,
    });
    await createCourseOfferingFixture(prisma, {
      courseId,
      semesterId,
      group: 'B',
      teacherId: president.user.id,
    });

    const res = await request(app)
      .get('/my-courses')
      .set('Authorization', `Bearer ${president.token}`);

    expect(res.status).toBe(200);
    const body = myCoursesResponseSchema.parse(res.body);
    expect(body.total).toBe(1);
    expect(body.items[0]?.group).toBe('B');
    expect(body.items[0]?.teacher?.id).toBe(president.user.id);
  }, 5_000);

  it('rejects pageSize above maximum and unknown query fields with 400', async () => {
    const teacher = await createActor(['TEACHER']);

    const tooMany = await request(app)
      .get('/my-courses?pageSize=101')
      .set('Authorization', `Bearer ${teacher.token}`);
    expect(tooMany.status).toBe(400);

    const unknown = await request(app)
      .get('/my-courses?teacherId=other')
      .set('Authorization', `Bearer ${teacher.token}`);
    expect(unknown.status).toBe(400);
  }, 5_000);

  it('returns 403 without academico.ver', async () => {
    const actorWithoutPerm = await createActor([]);
    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'get',
      path: '/my-courses',
      authHeader: actorWithoutPerm.authHeader,
      actorId: actorWithoutPerm.user.id,
      expectedPermission: 'academico.ver',
    });
  }, 5_000);
});
