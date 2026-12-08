import { pendingInstrumentsResponseSchema } from '@sigoa/shared';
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
import { createInstrumentFixture } from '../../../../test/factories/instruments.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /instruments/pending-approval (PostgreSQL real, HU-057, INC-3)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-pending-http',
  });

  const emailSender = new InMemoryEmailSender();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        env,
        dbProvider: uow,
        unitOfWork: uow,
        auditLogger: auditServices.auditLogger,
        emailSender,
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('returns 200 with an empty list and with only PENDING_APPROVAL instruments for the president', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });

    const emptyRes = await request(app)
      .get('/instruments/pending-approval')
      .set('Authorization', president.authHeader);
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.headers['cache-control']).toBe('no-store');
    expect(pendingInstrumentsResponseSchema.parse(emptyRes.body)).toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });

    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });
    await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Borrador',
      status: 'DRAFT',
    });
    const pending = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Pendiente de revisión',
      status: 'PENDING_APPROVAL',
    });

    const filledRes = await request(app)
      .get('/instruments/pending-approval')
      .set('Authorization', president.authHeader);
    expect(filledRes.status).toBe(200);
    const parsed = pendingInstrumentsResponseSchema.parse(filledRes.body);
    expect(parsed.total).toBe(1);
    expect(parsed.items[0]?.id).toBe(pending.id);
    expect(parsed.items[0]?.status).toBe('PENDING_APPROVAL');
  }, 5_000);

  it('returns 400 for out-of-bounds pagination or unknown query parameters', async () => {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });

    expect(
      (
        await request(app)
          .get('/instruments/pending-approval?page=0')
          .set('Authorization', president.authHeader)
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .get('/instruments/pending-approval?pageSize=0')
          .set('Authorization', president.authHeader)
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .get('/instruments/pending-approval?pageSize=51')
          .set('Authorization', president.authHeader)
      ).status,
    ).toBe(400);

    expect(
      (
        await request(app)
          .get('/instruments/pending-approval?extra=1')
          .set('Authorization', president.authHeader)
      ).status,
    ).toBe(400);
  }, 5_000);

  it('returns 403 for teachers and quality committee members', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const committeeMember = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['QUALITY_COMMITTEE'],
    });

    const teacherRes = await request(app)
      .get('/instruments/pending-approval')
      .set('Authorization', teacher.authHeader);
    expect(teacherRes.status).toBe(403);

    const committeeRes = await request(app)
      .get('/instruments/pending-approval')
      .set('Authorization', committeeMember.authHeader);
    expect(committeeRes.status).toBe(403);
  }, 5_000);
});
