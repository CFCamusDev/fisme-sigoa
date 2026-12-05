import { studyPlanListResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /study-plans (PostgreSQL real, HU-049, INC-1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-study-plans-list',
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

  it('lists plans paginated', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { programId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-list-1',
      curriculumNumber: 3,
      version: 1,
      status: 'HISTORICAL',
    });
    await createStudyPlanFixture(prisma, {
      programId,
      createProgram: false,
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });
    await createStudyPlanFixture(prisma, {
      programId,
      createProgram: false,
      curriculumNumber: 5,
      version: 1,
      status: 'HISTORICAL',
    });

    const page1Res = await request(app)
      .get('/study-plans?page=1&pageSize=2')
      .set('Authorization', `Bearer ${member.accessToken}`);

    expect(page1Res.status).toBe(200);
    expect(page1Res.headers['cache-control']).toBe('no-store');
    const page1 = studyPlanListResponseSchema.parse(page1Res.body);
    expect(page1.total).toBe(3);
    expect(page1.items.map((item) => item.curriculumNumber)).toEqual([4, 5]);
    expect(page1.items[0]?.status).toBe('CURRENT');

    const page2Res = await request(app)
      .get('/study-plans?page=2&pageSize=2')
      .set('Authorization', `Bearer ${member.accessToken}`);

    expect(page2Res.status).toBe(200);
    const page2 = studyPlanListResponseSchema.parse(page2Res.body);
    expect(page2.items.map((item) => item.curriculumNumber)).toEqual([3]);
  }, 5_000);

  it('returns 400 for an out-of-range page size or unknown query field', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const outOfRangeRes = await request(app)
      .get('/study-plans?page=1&pageSize=51')
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(outOfRangeRes.status).toBe(400);

    const unknownFieldRes = await request(app)
      .get('/study-plans?extra=1')
      .set('Authorization', `Bearer ${member.accessToken}`);
    expect(unknownFieldRes.status).toBe(400);
  }, 5_000);

  it('returns 403 without academico.ver', async () => {
    const student = await createActor(['STUDENT']);

    const res = await request(app)
      .get('/study-plans')
      .set('Authorization', `Bearer ${student.accessToken}`);

    expect(res.status).toBe(403);
  }, 5_000);

  it('returns 403 for a teacher with only own scope', async () => {
    const teacher = await createActor(['TEACHER']);

    const res = await request(app)
      .get('/study-plans')
      .set('Authorization', `Bearer ${teacher.accessToken}`);

    expect(res.status).toBe(403);
  }, 5_000);
});
