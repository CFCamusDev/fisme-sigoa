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

describe('POST /improvement-plans/:id/close concurrency (PostgreSQL real, HU-096, T-096-14)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-improvement-close-conc',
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

  it('closes the plan exactly once under concurrent requests', async () => {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['QUALITY_COMMITTEE_PRESIDENT'],
    });
    const scenario = await createImprovementScenario(prisma);

    for (let round = 1; round <= 3; round += 1) {
      const planId = await createImprovementPlanFixture(prisma, scenario, 'IN_FOLLOW_UP');
      await createImprovementActionFixture(
        prisma,
        scenario,
        round,
        {},
        { status: 'EVALUATED', planId },
      );

      const responses = await Promise.all(
        Array.from({ length: 8 }, () =>
          request(app)
            .post(`/improvement-plans/${planId}/close`)
            .set('Authorization', `Bearer ${president.token}`)
            .send({}),
        ),
      );

      const statuses = responses.map((res) => res.status);
      expect(statuses.filter((status) => status === 200)).toHaveLength(1);
      expect(statuses.filter((status) => status === 409)).toHaveLength(7);

      const auditRows = await prisma.auditLog.findMany({
        where: { entity: 'ImprovementPlan', entityId: planId, action: 'STATE_CHANGE' },
      });
      expect(auditRows).toHaveLength(1);
      expect(auditRows[0]?.after).toMatchObject({ status: 'CLOSED' });
    }
  }, 15_000);
});
