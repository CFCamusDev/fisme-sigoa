import { randomUUID } from 'node:crypto';
import { improvementPlanSchema } from '@sigoa/shared';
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
  createImprovementActionFixture,
  createImprovementScenario,
} from '../../../../test/factories/improvement-actions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('POST /improvement-plans (PostgreSQL real, HU-065, T-065-17)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-improvement-plans-post',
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

  it('creates a draft plan and returns it', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const actionA = await createImprovementActionFixture(prisma, scenario, 1);
    const actionB = await createImprovementActionFixture(prisma, scenario, 2);

    const response = await request(app)
      .post('/improvement-plans')
      .set('Authorization', `Bearer ${president.token}`)
      .send({ year: 2027, actionIds: [actionA, actionB] });

    expect(response.status).toBe(201);
    const dto = improvementPlanSchema.parse(response.body);
    expect(dto).toMatchObject({
      programId: scenario.programId,
      year: 2027,
      status: 'DRAFT',
      resolutionId: null,
      submittedAt: null,
      approvedAt: null,
      actionCount: 2,
    });

    const auditCount = await prisma.auditLog.count({
      where: { entity: 'ImprovementPlan', entityId: dto.id, actor: president.user.id },
    });
    expect(auditCount).toBe(1);
  }, 5_000);

  it('rejects 400 on invalid payloads', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const tooMany = Array.from({ length: 101 }, (_, idx) => `action-${idx}`);

    const invalidBodies = [
      {},
      { year: 2027, actionIds: [] },
      { year: 2027, actionIds: tooMany },
      { year: 2027, actionIds: ['a-1', 'a-1'] },
      { year: 1999, actionIds: ['a-1'] },
      { year: 2101, actionIds: ['a-1'] },
      { year: 2027, actionIds: ['a-1'], programId: 'prog-1' },
    ];

    for (const payload of invalidBodies) {
      const res = await request(app)
        .post('/improvement-plans')
        .set('Authorization', `Bearer ${president.token}`)
        .send(payload);
      expect(res.status).toBe(400);
    }
  }, 5_000);

  it('rejects 401 without token and 403 without plan_mejora.editar', async () => {
    const unauthenticated = await request(app)
      .post('/improvement-plans')
      .send({ year: 2027, actionIds: ['a-1'] });
    expect(unauthenticated.status).toBe(401);

    const actor = await createActor([]);
    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'post',
      path: '/improvement-plans',
      authHeader: actor.authHeader,
      actorId: actor.user.id,
      expectedPermission: 'plan_mejora.editar',
      body: { year: 2027, actionIds: ['a-1'] },
    });
  }, 5_000);

  it('returns 409 on duplicate year or unavailable actions', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const actionA = await createImprovementActionFixture(prisma, scenario, 1);
    const actionB = await createImprovementActionFixture(prisma, scenario, 2);

    const first = await request(app)
      .post('/improvement-plans')
      .set('Authorization', `Bearer ${president.token}`)
      .send({ year: 2027, actionIds: [actionA] });
    expect(first.status).toBe(201);

    const duplicateYear = await request(app)
      .post('/improvement-plans')
      .set('Authorization', `Bearer ${president.token}`)
      .send({ year: 2027, actionIds: [actionB] });
    expect(duplicateYear.status).toBe(409);

    const alreadyLinked = await request(app)
      .post('/improvement-plans')
      .set('Authorization', `Bearer ${president.token}`)
      .send({ year: 2028, actionIds: [actionA] });
    expect(alreadyLinked.status).toBe(409);

    const missingAction = await request(app)
      .post('/improvement-plans')
      .set('Authorization', `Bearer ${president.token}`)
      .send({ year: 2028, actionIds: [randomUUID()] });
    expect(missingAction.status).toBe(409);
  }, 5_000);
});
