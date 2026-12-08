import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { PARAMETER_CATALOG } from '../../../parameters/domain/policies/parameter-catalog.js';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createReviewedAttributeScenario } from '../../../../test/factories/attribute-results.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

const ROUNDS = 3;
const CALLERS = 5;

describe('POST /results/graduate-attributes/recalculate concurrency (PostgreSQL real, HU-061, T-061-20)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-results-recalculate-race',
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
    await prisma.parameter.createMany({
      data: Object.values(PARAMETER_CATALOG).map((definition) => ({
        key: definition.key,
        value: definition.defaultValue,
        effectiveFromSemesterId: null,
        createdBy: 'SEED',
      })),
    });
  });

  it('lets exactly one of 5 simultaneous recalculations with the same base version win', async () => {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });

    for (let round = 0; round < ROUNDS; round++) {
      const scenario = await createReviewedAttributeScenario(prisma);

      const responses = await Promise.all(
        Array.from({ length: CALLERS }, () =>
          request(app)
            .post('/results/graduate-attributes/recalculate')
            .set('Authorization', `Bearer ${president.token}`)
            .send({ semester: scenario.semesterCode, baseVersion: 0 }),
        ),
      );

      expect(responses.filter((response) => response.status === 200)).toHaveLength(1);
      expect(responses.filter((response) => response.status === 409)).toHaveLength(CALLERS - 1);
      expect(
        await prisma.attributeResult.count({
          where: { semesterId: scenario.semesterId, attributeId: scenario.attributeId },
        }),
      ).toBe(1);
      expect(
        await prisma.auditLog.count({
          where: { entity: 'AttributeResult', entityId: scenario.semesterId },
        }),
      ).toBe(1);
    }
  }, 5_000);
});
