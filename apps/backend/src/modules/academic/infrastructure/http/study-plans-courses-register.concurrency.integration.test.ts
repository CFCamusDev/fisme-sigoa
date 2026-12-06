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

describe('POST /study-plans/:id/courses concurrency (PostgreSQL real, HU-050, T-050-16)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-courses-reg-conc',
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

  it('accepts only one of two simultaneous requests with the same code', async () => {
    const member = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_MEMBER'],
    });
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-http-conc',
    });

    for (let round = 0; round < 3; round += 1) {
      const code = `SI-${200 + round}`;
      const [first, second] = await Promise.all([
        request(app)
          .post(`/study-plans/${studyPlanId}/courses`)
          .set('Authorization', `Bearer ${member.token}`)
          .send({ cycle: 1, code, name: `Curso ${code}`, credits: 4 }),
        request(app)
          .post(`/study-plans/${studyPlanId}/courses`)
          .set('Authorization', `Bearer ${member.token}`)
          .send({ cycle: 1, code: code.toLowerCase(), name: `Curso ${code}`, credits: 4 }),
      ]);

      const statuses = [first.status, second.status].sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);
    }
  }, 5_000);
});
