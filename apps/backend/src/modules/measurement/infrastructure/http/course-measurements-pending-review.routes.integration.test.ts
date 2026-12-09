import { pendingReviewMeasurementsResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createMeasurementScenarioFixture } from '../../../../test/factories/course-measurements.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /measurements/pending-review (PostgreSQL real, HU-059, INC-2)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-measurement-pending',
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

  it('lists only sent measurements, oldest first, without personal data', async () => {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const newer = await createMeasurementScenarioFixture(prisma, {
      teacherId: president.user.id,
      status: 'SENT',
      submittedAt: new Date('2026-05-12T10:00:00.000Z'),
    });
    const older = await createMeasurementScenarioFixture(prisma, {
      teacherId: president.user.id,
      status: 'SENT',
      submittedAt: new Date('2026-05-10T10:00:00.000Z'),
    });
    await createMeasurementScenarioFixture(prisma, { teacherId: president.user.id });
    await createMeasurementScenarioFixture(prisma, {
      teacherId: president.user.id,
      status: 'REVIEWED',
      submittedAt: new Date('2026-05-09T10:00:00.000Z'),
    });

    const response = await request(app)
      .get('/measurements/pending-review')
      .set('Authorization', president.authHeader);

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toContain('no-store');
    const parsed = pendingReviewMeasurementsResponseSchema.parse(response.body);
    expect(parsed.total).toBe(2);
    expect(parsed.items.map((item) => item.id)).toEqual([
      older.measurement.id,
      newer.measurement.id,
    ]);
    expect(parsed).toMatchObject({ page: 1, pageSize: 20 });
    expect(JSON.stringify(response.body)).not.toMatch(/dni|email/i);
  }, 5_000);

  it('returns an empty page when nothing is waiting for review', async () => {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });

    const response = await request(app)
      .get('/measurements/pending-review?page=2&pageSize=5')
      .set('Authorization', president.authHeader);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ items: [], total: 0, page: 2, pageSize: 5 });
  }, 5_000);

  it('returns 400 for out of range pagination and unknown query parameters', async () => {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });

    for (const query of [
      'page=0',
      'page=-1',
      'pageSize=0',
      'pageSize=51',
      'page=abc',
      'status=SENT',
    ]) {
      const response = await request(app)
        .get(`/measurements/pending-review?${query}`)
        .set('Authorization', president.authHeader);
      expect(response.status, query).toBe(400);
    }
  }, 5_000);

  it('returns 401 without token and 403 without the review permission', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const constituent = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: [],
    });

    expect((await request(app).get('/measurements/pending-review')).status).toBe(401);
    for (const actor of [teacher, constituent]) {
      const response = await request(app)
        .get('/measurements/pending-review')
        .set('Authorization', actor.authHeader);
      expect(response.status).toBe(403);
    }
  }, 5_000);
});
