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
import { createRegisteredResolution } from '../../../../test/factories/resolutions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';
import { ImprovementPlan } from '../../domain/entities/improvement-plan.js';
import { PrismaImprovementPlanRepository } from '../prisma/prisma-improvement-plan-repository.js';

describe('POST /improvement-plans/:id/approval (PostgreSQL real, HU-065, T-065-18)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-improvement-plans-approval',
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

  it('submits a draft plan for approval with a registered improvement plan resolution', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const actionId = await createImprovementActionFixture(prisma, scenario, 1);
    const resolutionId = await createRegisteredResolution(prisma, null, {
      type: 'IMPROVEMENT_PLAN',
      number: `RD-PM-${randomUUID().slice(0, 6)}/2027`,
      createdBy: president.user.id,
    });

    const plan = ImprovementPlan.create({
      id: randomUUID(),
      programId: scenario.programId,
      year: 2027,
      actionIds: [actionId],
      createdBy: president.user.id,
      now: new Date('2027-04-01T10:00:00.000Z'),
    });
    await unitOfWork.run(() => planRepository.createAndLinkActions(plan));

    const res = await request(app)
      .post(`/improvement-plans/${plan.id}/approval`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({ resolutionId });

    expect(res.status).toBe(200);
    const dto = improvementPlanSchema.parse(res.body);
    expect(dto).toMatchObject({
      id: plan.id,
      status: 'PENDING_APPROVAL',
      resolutionId,
    });
    expect(dto.submittedAt).not.toBeNull();

    const auditCount = await prisma.auditLog.count({
      where: {
        entity: 'ImprovementPlan',
        entityId: plan.id,
        action: 'STATE_CHANGE',
        actor: president.user.id,
      },
    });
    expect(auditCount).toBe(1);
  }, 5_000);

  it('rejects 400 on invalid body and 404 when the plan does not exist', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const invalidBodies = [{}, { resolutionId: '' }, { resolutionId: 'res-1', extra: true }];
    for (const payload of invalidBodies) {
      const res = await request(app)
        .post('/improvement-plans/plan-1/approval')
        .set('Authorization', `Bearer ${president.token}`)
        .send(payload);
      expect(res.status).toBe(400);
    }

    const notFound = await request(app)
      .post(`/improvement-plans/${randomUUID()}/approval`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({ resolutionId: randomUUID() });
    expect(notFound.status).toBe(404);
  }, 5_000);

  it('rejects 401 without token and 403 without plan_mejora.editar', async () => {
    const unauthenticated = await request(app)
      .post('/improvement-plans/plan-1/approval')
      .send({ resolutionId: 'res-1' });
    expect(unauthenticated.status).toBe(401);

    const actor = await createActor([]);
    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'post',
      path: '/improvement-plans/plan-1/approval',
      authHeader: actor.authHeader,
      actorId: actor.user.id,
      expectedPermission: 'plan_mejora.editar',
      body: { resolutionId: 'res-1' },
    });
  }, 5_000);

  it('returns 409 when resolution is ineligible or plan is already submitted', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const actionA = await createImprovementActionFixture(prisma, scenario, 1);
    const actionB = await createImprovementActionFixture(prisma, scenario, 2);
    const resolutionId = await createRegisteredResolution(prisma, null, {
      type: 'IMPROVEMENT_PLAN',
      number: `RD-PM-${randomUUID().slice(0, 6)}/2027`,
      createdBy: president.user.id,
    });

    const plan1 = ImprovementPlan.create({
      id: randomUUID(),
      programId: scenario.programId,
      year: 2027,
      actionIds: [actionA],
      createdBy: president.user.id,
      now: new Date('2027-04-01T10:00:00.000Z'),
    });
    const plan2 = ImprovementPlan.create({
      id: randomUUID(),
      programId: scenario.programId,
      year: 2028,
      actionIds: [actionB],
      createdBy: president.user.id,
      now: new Date('2027-04-01T10:00:00.000Z'),
    });
    await unitOfWork.run(async () => {
      await planRepository.createAndLinkActions(plan1);
      await planRepository.createAndLinkActions(plan2);
    });

    const missingResolution = await request(app)
      .post(`/improvement-plans/${plan1.id}/approval`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({ resolutionId: randomUUID() });
    expect(missingResolution.status).toBe(409);

    const firstSubmit = await request(app)
      .post(`/improvement-plans/${plan1.id}/approval`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({ resolutionId });
    expect(firstSubmit.status).toBe(200);

    const secondSubmitSamePlan = await request(app)
      .post(`/improvement-plans/${plan1.id}/approval`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({ resolutionId });
    expect(secondSubmitSamePlan.status).toBe(409);

    const reuseResolution = await request(app)
      .post(`/improvement-plans/${plan2.id}/approval`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({ resolutionId });
    expect(reuseResolution.status).toBe(409);
  }, 5_000);
});
