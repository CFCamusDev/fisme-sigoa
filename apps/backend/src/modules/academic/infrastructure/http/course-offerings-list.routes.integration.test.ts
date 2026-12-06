import { courseOfferingListResponseSchema } from '@sigoa/shared';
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
  createCourseOfferingFixture,
  createTeacherFixture,
} from '../../../../test/factories/course-offerings.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { createSemesterFixture } from '../../../../test/factories/semesters.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /course-offerings (PostgreSQL real, HU-051, INC-1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-offerings-list',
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

  it('returns the page of the semester', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-co-http-list',
    });
    const { courseId } = await createCourseFixture(prisma, {
      studyPlanId,
      code: 'SI-301',
      name: 'Gobierno de TI',
    });
    const { semesterId } = await createSemesterFixture(prisma, { code: '2026-II' });
    const teacher = await createTeacherFixture(prisma);

    await createCourseOfferingFixture(prisma, {
      courseId,
      semesterId,
      group: 'A',
      teacherId: teacher.teacherId,
    });

    const res = await request(app)
      .get(`/course-offerings?semesterId=${semesterId}`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = courseOfferingListResponseSchema.parse(res.body);
    expect(body.total).toBe(1);
    expect(body.items[0]?.course.name).toBe('Gobierno de TI');
    expect(body.items[0]?.teacher?.id).toBe(teacher.teacherId);
  }, 5_000);

  it('returns an empty page for a semester without offerings', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { semesterId } = await createSemesterFixture(prisma, { code: '2026-III' });

    const res = await request(app)
      .get(`/course-offerings?semesterId=${semesterId}`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(200);
    const body = courseOfferingListResponseSchema.parse(res.body);
    expect(body.items).toEqual([]);
    expect(body.total).toBe(0);
  }, 5_000);

  it('rejects missing semesterId, pageSize above maximum and unknown query fields with 400', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const missingSem = await request(app)
      .get('/course-offerings')
      .set('Authorization', `Bearer ${member.token}`);
    expect(missingSem.status).toBe(400);

    const tooMany = await request(app)
      .get('/course-offerings?semesterId=sem-1&pageSize=101')
      .set('Authorization', `Bearer ${member.token}`);
    expect(tooMany.status).toBe(400);

    const unknown = await request(app)
      .get('/course-offerings?semesterId=sem-1&extra=1')
      .set('Authorization', `Bearer ${member.token}`);
    expect(unknown.status).toBe(400);
  }, 5_000);

  it('returns 403 to a teacher with only own scope and without permission', async () => {
    const actorWithoutPerm = await createActor([]);
    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'get',
      path: '/course-offerings?semesterId=sem-1',
      authHeader: actorWithoutPerm.authHeader,
      actorId: actorWithoutPerm.user.id,
      expectedPermission: 'academico.ver',
    });

    const teacher = await createActor(['TEACHER']);
    const res = await request(app)
      .get('/course-offerings?semesterId=sem-1')
      .set('Authorization', `Bearer ${teacher.token}`);
    expect(res.status).toBe(403);
  }, 5_000);

  it('returns 404 for an unknown semester', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const res = await request(app)
      .get('/course-offerings?semesterId=missing-semester')
      .set('Authorization', `Bearer ${member.token}`);
    expect(res.status).toBe(404);
  }, 5_000);
});
