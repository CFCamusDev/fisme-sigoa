import { openAlignmentMatrixResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCatalogFixture } from '../../../../test/factories/catalog.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

function createStartGate() {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { ready, release };
}

describe('POST /alignment-matrices concurrency (PostgreSQL real)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-alignment-post-conc',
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

  it('returns one created response and the rest existing under simultaneous POSTs', async () => {
    const member = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_MEMBER'],
    });

    for (let round = 0; round < 3; round += 1) {
      const catalog = await createCatalogFixture(prisma, {
        programId: `prog-http-post-conc-${round}`,
      });
      const plan = await createStudyPlanFixture(prisma, {
        programId: catalog.programId,
        createProgram: false,
      });

      const gate = createStartGate();
      const tasks = Array.from({ length: 5 }, () =>
        (async () => {
          await gate.ready;
          return request(app)
            .post('/api/v1/alignment-matrices')
            .set('Authorization', `Bearer ${member.accessToken}`)
            .send({ studyPlanId: plan.studyPlanId });
        })(),
      );

      await Promise.resolve();
      gate.release();

      const responses = await Promise.all(tasks);
      const statuses = responses.map((res) => res.status);
      expect(statuses.filter((status) => status === 201)).toHaveLength(1);
      expect(statuses.filter((status) => status === 200)).toHaveLength(4);

      const bodies = responses.map((res) => openAlignmentMatrixResponseSchema.parse(res.body));
      const matrixIds = new Set(bodies.map((body) => body.view.matrix?.id));
      expect(matrixIds.size).toBe(1);
    }
  }, 5_000);
});
