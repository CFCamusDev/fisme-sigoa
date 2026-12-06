import { COURSE_LIST_PAGE_SIZE_MAX, courseListResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /study-plans/:id/courses (PostgreSQL real, HU-050, INC-1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-courses-list',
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

  it('returns the page ordered by cycle and code', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-courses-list-order',
    });

    await createCourseFixture(prisma, {
      studyPlanId,
      cycle: 2,
      code: 'SI-201',
      name: 'Base de Datos',
      credits: 4,
    });
    await createCourseFixture(prisma, {
      studyPlanId,
      cycle: 1,
      code: 'SI-102',
      name: 'Cálculo I',
      credits: 4,
    });
    await createCourseFixture(prisma, {
      studyPlanId,
      cycle: 1,
      code: 'SI-101',
      name: 'Algoritmos',
      credits: 4,
    });

    const res = await request(app)
      .get(`/study-plans/${studyPlanId}/courses?page=1&pageSize=2`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const dto = courseListResponseSchema.parse(res.body);
    expect(dto.total).toBe(3);
    expect(dto.items.map((item) => item.code)).toEqual(['SI-101', 'SI-102']);
  }, 5_000);

  it('returns an empty page', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-courses-list-empty',
    });

    const res = await request(app)
      .get(`/study-plans/${studyPlanId}/courses`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(200);
    const dto = courseListResponseSchema.parse(res.body);
    expect(dto).toEqual({
      items: [],
      page: 1,
      pageSize: 20,
      total: 0,
    });
  }, 5_000);

  it('rejects pageSize above the maximum and unknown query fields', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-courses-list-invalid',
    });

    const oversizedRes = await request(app)
      .get(`/study-plans/${studyPlanId}/courses?pageSize=${COURSE_LIST_PAGE_SIZE_MAX + 1}`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(oversizedRes.status).toBe(400);

    const unknownRes = await request(app)
      .get(`/study-plans/${studyPlanId}/courses?extra=1`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(unknownRes.status).toBe(400);
  }, 5_000);

  it('returns 403 without academico.ver', async () => {
    const unauthorized = await createActor([]);

    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'get',
      path: '/study-plans/sp-1/courses',
      authHeader: `Bearer ${unauthorized.token}`,
      actorId: unauthorized.user.id,
      expectedPermission: 'academico.ver',
    });
  }, 5_000);

  it('returns 404 for an unknown plan', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const res = await request(app)
      .get('/study-plans/unknown-plan/courses')
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(404);
  }, 5_000);
});
