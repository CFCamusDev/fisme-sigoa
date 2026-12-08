import { attributesBelowTargetResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createReviewedAttributeScenario } from '../../../../test/factories/attribute-results.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { seedDefaultParameters } from '../../../../test/factories/default-parameters.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /results/graduate-attributes/below-target (PostgreSQL real, HU-062, T-062-10)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-results-below-target',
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
    await seedDefaultParameters(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const getBelowTarget = (token: string, semester: string) =>
    request(app)
      .get('/results/graduate-attributes/below-target')
      .query({ semester })
      .set('Authorization', `Bearer ${token}`);

  const loadResults = (token: string, semester: string) =>
    request(app)
      .get('/results/graduate-attributes')
      .query({ semester })
      .set('Authorization', `Bearer ${token}`);

  it('returns the attributes that miss the target', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    // 13 de 20 evaluados = 65 % frente a la meta por defecto de 70 %.
    const scenario = await createReviewedAttributeScenario(prisma, { achieved: 13, evaluated: 20 });
    await loadResults(president.token, scenario.semesterCode);

    const response = await getBelowTarget(president.token, scenario.semesterCode);

    expect(response.status).toBe(200);
    const body = attributesBelowTargetResponseSchema.parse(response.body);
    expect(body).toMatchObject({ semesterCode: scenario.semesterCode, version: 1, closed: false });
    const item = body.items.find((row) => row.attributeId === scenario.attributeId);
    expect(item).toMatchObject({ combinedAchievement: 65, target: 70, shortfall: 5 });
    const stored = await prisma.attributeResult.findFirstOrThrow({
      where: { semesterId: scenario.semesterId, attributeId: scenario.attributeId },
    });
    expect(item?.attributeResultId).toBe(stored.id);
  }, 5_000);

  it('omits the attributes that meet the target', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const scenario = await createReviewedAttributeScenario(prisma, { achieved: 15, evaluated: 20 });
    await loadResults(member.token, scenario.semesterCode);

    const response = await getBelowTarget(member.token, scenario.semesterCode);

    expect(response.status).toBe(200);
    expect(
      attributesBelowTargetResponseSchema
        .parse(response.body)
        .items.some((row) => row.attributeId === scenario.attributeId),
    ).toBe(false);
  }, 5_000);

  it('returns version 0 and no items for a semester without stored results and writes nothing', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const scenario = await createReviewedAttributeScenario(prisma, { achieved: 13, evaluated: 20 });

    const response = await getBelowTarget(member.token, scenario.semesterCode);

    expect(response.status).toBe(200);
    expect(attributesBelowTargetResponseSchema.parse(response.body)).toMatchObject({
      version: 0,
      items: [],
    });
    expect(await prisma.attributeResult.count({ where: { semesterId: scenario.semesterId } })).toBe(
      0,
    );
  }, 5_000);

  it('returns 400 for a missing, malformed, oversized or unknown query', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const auth = { Authorization: `Bearer ${member.token}` };

    const missing = await request(app).get('/results/graduate-attributes/below-target').set(auth);
    const malformed = await getBelowTarget(member.token, '2026-III');
    const oversized = await getBelowTarget(member.token, `2026-I${'x'.repeat(500)}`);
    const unknown = await request(app)
      .get('/results/graduate-attributes/below-target')
      .query({ semester: '2026-I', page: '1' })
      .set(auth);

    for (const response of [missing, malformed, oversized, unknown]) {
      expect(response.status).toBe(400);
    }
  }, 5_000);

  it('returns 401 without token and 403 without resultado.ver', async () => {
    const unauthenticated = await request(app)
      .get('/results/graduate-attributes/below-target')
      .query({ semester: '2026-I' });
    expect(unauthenticated.status).toBe(401);

    const withoutRole = await createActor([]);
    const teacher = await createActor(['TEACHER']);
    for (const actor of [withoutRole, teacher]) {
      const forbidden = await getBelowTarget(actor.token, '2026-I');
      expect(forbidden.status).toBe(403);
    }
  }, 5_000);

  it('returns 404 for an unknown semester', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await getBelowTarget(member.token, '2099-II');

    expect(response.status).toBe(404);
  }, 5_000);
});
