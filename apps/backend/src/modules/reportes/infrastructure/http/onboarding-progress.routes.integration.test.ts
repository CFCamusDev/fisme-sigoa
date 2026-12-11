import { onboardingProgressResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /me/onboarding-progress (PostgreSQL real, HU-095, T-095-13)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-onboarding-progress',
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

  const getProgress = (token: string, query: Record<string, string> = {}) =>
    request(app)
      .get('/me/onboarding-progress')
      .query(query)
      .set('Authorization', `Bearer ${token}`);

  const keysOf = (body: unknown) =>
    onboardingProgressResponseSchema.parse(body).milestones.map((milestone) => milestone.key);

  it.each([
    ['ADMINISTRATOR', 'SEMESTER_CURRENT'],
    ['COMMITTEE_PRESIDENT', 'INSTRUMENTS_PENDING'],
    ['COMMITTEE_MEMBER', 'STAKEHOLDERS'],
    ['TEACHER', 'MY_OFFERING'],
  ])('returns 200 with its own milestones for %s', async (role, expectedKey) => {
    const actor = await createActor([role]);

    const response = await getProgress(actor.token);

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(keysOf(response.body)).toContain(expectedKey);
  });

  it('returns 200 for the director with only consultation milestones', async () => {
    const actor = await createActor(['PROGRAM_DIRECTOR']);

    const response = await getProgress(actor.token);

    expect(response.status).toBe(200);
    const keys = keysOf(response.body);
    expect(keys).toContain('RESULTS_AVAILABLE');
    expect(keys.some((key) => key.startsWith('MY_'))).toBe(false);
  });

  it('returns an empty list for a user without permissions', async () => {
    const actor = await createActor([]);

    const response = await getProgress(actor.token);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ milestones: [] });
  });

  it('gives a teacher its own milestones and none of the ones that need other permissions', async () => {
    const actor = await createActor(['TEACHER']);

    const response = await getProgress(actor.token);

    const keys = keysOf(response.body);
    expect(keys).toEqual(
      expect.arrayContaining([
        'MY_OFFERING',
        'MY_INSTRUMENT_SENT',
        'MY_INSTRUMENT_APPROVED',
        'MY_MEASUREMENT_SENT',
        'MY_MEASUREMENT_REVIEWED',
      ]),
    );
    for (const hidden of [
      'SEMESTER_CURRENT',
      'TEACHER_ACCOUNTS',
      'OFFERING_WITH_TEACHER',
      'INSTRUMENTS_PENDING',
      'MEASUREMENTS_PENDING',
      'RESULTS_AVAILABLE',
    ]) {
      expect(keys, hidden).not.toContain(hidden);
    }
  });

  it('gives the administrator no own-scope milestones', async () => {
    const actor = await createActor(['ADMINISTRATOR']);

    const response = await getProgress(actor.token);

    expect(keysOf(response.body).some((key) => key.startsWith('MY_'))).toBe(false);
  });

  it('returns every visible milestone as pending on a complete empty database', async () => {
    const actor = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await getProgress(actor.token);

    const { milestones } = onboardingProgressResponseSchema.parse(response.body);
    expect(milestones.length).toBeGreaterThan(0);
    const queues = ['INSTRUMENTS_PENDING', 'MEASUREMENTS_PENDING', 'UNMET_WITHOUT_ACTION'];
    for (const milestone of milestones) {
      // Las colas vacías están listas; el resto, pendiente.
      expect(milestone.done, milestone.key).toBe(queues.includes(milestone.key));
    }
  });

  it('answers within 5 seconds', async () => {
    const actor = await createActor(['ADMINISTRATOR']);
    const startedAt = Date.now();

    const response = await getProgress(actor.token);

    expect(response.status).toBe(200);
    expect(Date.now() - startedAt).toBeLessThan(5000);
  }, 5000);

  it('returns 401 without a session', async () => {
    const response = await request(app).get('/me/onboarding-progress');

    expect(response.status).toBe(401);
  });

  it('returns 401 with an invalid token', async () => {
    const response = await getProgress('not-a-token');

    expect(response.status).toBe(401);
  });

  it('rejects unknown query params with 400', async () => {
    const actor = await createActor(['ADMINISTRATOR']);

    const response = await getProgress(actor.token, { page: '1' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});
