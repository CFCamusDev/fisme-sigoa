import { randomUUID } from 'node:crypto';
import { improvementPlanDetailSchema, listImprovementPlansResponseSchema } from '@sigoa/shared';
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
import { ImprovementPlan } from '../../domain/entities/improvement-plan.js';
import { PrismaImprovementPlanRepository } from '../prisma/prisma-improvement-plan-repository.js';

describe('GET /improvement-plans and GET /improvement-plans/:id (PostgreSQL real, HU-065, INC-1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-improvement-plans-read',
  });
  const emailSender = new InMemoryEmailSender();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(unitOfWork);
  const planRepository = new PrismaImprovementPlanRepository(unitOfWork);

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

  it('lists plans paginated and returns a plan with its actions', async () => {
    const viewer = await createActor(['COMMITTEE_MEMBER']);
    const scenario = await createImprovementScenario(prisma);
    const actionId = await createImprovementActionFixture(prisma, scenario, 1);

    const plan = ImprovementPlan.create({
      id: randomUUID(),
      programId: scenario.programId,
      year: 2027,
      actionIds: [actionId],
      createdBy: viewer.user.id,
      now: new Date('2027-04-01T10:00:00.000Z'),
    });
    await unitOfWork.run(() => planRepository.createAndLinkActions(plan));

    const listRes = await request(app)
      .get('/improvement-plans?page=1&pageSize=10&year=2027&status=DRAFT')
      .set('Authorization', `Bearer ${viewer.token}`);

    expect(listRes.status).toBe(200);
    const parsedList = listImprovementPlansResponseSchema.parse(listRes.body);
    expect(parsedList.total).toBe(1);
    expect(parsedList.items[0]).toMatchObject({
      id: plan.id,
      year: 2027,
      status: 'DRAFT',
      actionCount: 1,
    });

    const detailRes = await request(app)
      .get(`/improvement-plans/${plan.id}`)
      .set('Authorization', `Bearer ${viewer.token}`);

    expect(detailRes.status).toBe(200);
    const parsedDetail = improvementPlanDetailSchema.parse(detailRes.body);
    expect(parsedDetail.id).toBe(plan.id);
    expect(parsedDetail.actions).toHaveLength(1);
    expect(parsedDetail.actions[0]?.id).toBe(actionId);

    const badPageSize = await request(app)
      .get('/improvement-plans?pageSize=101')
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(badPageSize.status).toBe(400);

    const unknownParam = await request(app)
      .get('/improvement-plans?extra=1')
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(unknownParam.status).toBe(400);

    const notFound = await request(app)
      .get(`/improvement-plans/${randomUUID()}`)
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(notFound.status).toBe(404);
  }, 5_000);

  it('rejects 401 without token and 403 without plan_mejora.ver', async () => {
    const unauthenticated = await request(app).get('/improvement-plans');
    expect(unauthenticated.status).toBe(401);

    const actor = await createActor([]);
    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'get',
      path: '/improvement-plans',
      authHeader: actor.authHeader,
      actorId: actor.user.id,
      expectedPermission: 'plan_mejora.ver',
    });
  }, 5_000);

  it('rejects 400 on GET /improvement-actions when withoutPlan is not boolean', async () => {
    const viewer = await createActor(['COMMITTEE_MEMBER']);
    const res = await request(app)
      .get('/improvement-actions?withoutPlan=not-a-bool')
      .set('Authorization', `Bearer ${viewer.token}`);
    expect(res.status).toBe(400);
  }, 5_000);
});
