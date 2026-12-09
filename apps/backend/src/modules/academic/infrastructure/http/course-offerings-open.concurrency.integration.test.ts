import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { createSemesterFixture } from '../../../../test/factories/semesters.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('POST /course-offerings concurrency (PostgreSQL real, HU-051, T-051-18)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-offerings-http-conc',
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

  it('accepts only one of two simultaneous requests for the same course semester and group', async () => {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-co-http-conc',
    });
    const { courseId } = await createCourseFixture(prisma, {
      studyPlanId,
      code: 'SI-301',
      name: 'Gobierno de TI',
    });
    const { semesterId } = await createSemesterFixture(prisma, { code: '2026-II' });

    for (let round = 0; round < 3; round += 1) {
      const group = `H${round + 1}`;
      const responses = await Promise.all([
        request(app)
          .post('/course-offerings')
          .set('Authorization', `Bearer ${president.token}`)
          .send({ courseId, semesterId, group }),
        request(app)
          .post('/course-offerings')
          .set('Authorization', `Bearer ${president.token}`)
          .send({ courseId, semesterId, group: group.toLowerCase() }),
      ]);

      const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409]);
    }
  }, 5_000);
});
