import { auditLogPageSchema } from '@sigoa/shared';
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
  createImprovementPlanFixture,
  createImprovementScenario,
} from '../../../../test/factories/improvement-actions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /auditoria readable records (PostgreSQL real, HU-096, T-096-19)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-audit-readable',
  });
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
        emailSender: new InMemoryEmailSender(),
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  async function closeRealPlan(actorUser: {
    names: string;
    firstSurname: string;
    secondSurname: string | null;
  }) {
    const admin = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['ADMINISTRATOR'],
    });
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
      names: actorUser.names,
      firstSurname: actorUser.firstSurname,
      secondSurname: actorUser.secondSurname ?? undefined,
    });
    const scenario = await createImprovementScenario(prisma);
    const planId = await createImprovementPlanFixture(prisma, scenario, 'IN_FOLLOW_UP');
    await createImprovementActionFixture(prisma, scenario, 1, {}, { status: 'EVALUATED', planId });

    const closeRes = await request(app)
      .post(`/improvement-plans/${planId}/close`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({});
    expect(closeRes.status).toBe(200);

    const auditRes = await request(app)
      .get('/auditoria')
      .query({ entity: 'ImprovementPlan' })
      .set('Authorization', `Bearer ${admin.token}`);
    expect(auditRes.status).toBe(200);
    return { planId, page: auditLogPageSchema.parse(auditRes.body) };
  }

  it('shows the actor name and plan label for a real plan closure', async () => {
    const { planId, page } = await closeRealPlan({
      names: 'Elena',
      firstSurname: 'Quispe',
      secondSurname: 'Huamán',
    });

    const item = page.items.find((row) => row.entityId === planId);
    expect(item).toBeDefined();
    expect(item?.action).toBe('STATE_CHANGE');
    expect(item?.actorName).toBe('Elena Quispe Huamán');
    expect(item?.entityLabel).toBe('2027');
  }, 5_000);

  it('formats a user without a second surname', async () => {
    const { planId, page } = await closeRealPlan({
      names: 'Marco',
      firstSurname: 'Rojas',
      secondSurname: null,
    });

    const item = page.items.find((row) => row.entityId === planId);
    expect(item?.actorName).toBe('Marco Rojas');
  }, 5_000);

  it('keeps before and after raw', async () => {
    const { planId, page } = await closeRealPlan({
      names: 'Elena',
      firstSurname: 'Quispe',
      secondSurname: 'Huamán',
    });

    const item = page.items.find((row) => row.entityId === planId);
    expect(item?.before).toMatchObject({ status: 'IN_FOLLOW_UP' });
    expect(item?.after).toMatchObject({ status: 'CLOSED' });
  }, 5_000);
});
