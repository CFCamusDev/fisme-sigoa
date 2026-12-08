import { attributeResultsResponseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { PARAMETER_CATALOG } from '../../../parameters/domain/policies/parameter-catalog.js';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import type { PrismaClient } from '../../../../shared/prisma/generated/client.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createReviewedAttributeScenario } from '../../../../test/factories/attribute-results.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

async function seedParameters(prisma: PrismaClient) {
  await prisma.parameter.createMany({
    data: Object.values(PARAMETER_CATALOG).map((definition) => ({
      key: definition.key,
      value: definition.defaultValue,
      effectiveFromSemesterId: null,
      createdBy: 'SEED',
    })),
  });
}

describe('GET /results/graduate-attributes (PostgreSQL real, HU-061, T-061-19)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-results-get-http',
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
    await seedParameters(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const getResults = (token: string, semester: string) =>
    request(app)
      .get('/results/graduate-attributes')
      .query({ semester })
      .set('Authorization', `Bearer ${token}`);

  it('returns the combined achievement of each attribute with its snapshot', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const scenario = await createReviewedAttributeScenario(prisma, { achieved: 15, evaluated: 20 });

    const response = await getResults(member.token, scenario.semesterCode);

    expect(response.status).toBe(200);
    const body = attributeResultsResponseSchema.parse(response.body);
    expect(body.version).toBe(1);
    expect(body.closed).toBe(false);
    const row = body.results.find((item) => item.attributeId === scenario.attributeId);
    expect(row?.directAchievement).toBe(75);
    expect(row?.parametersSnapshot.weights).toMatchObject({ direct: 70, indirect: 30 });
    expect(row?.parametersSnapshot.inputs).toMatchObject({
      directAchieved: 15,
      directEvaluated: 20,
    });
  }, 5_000);

  it('flags an attribute without indirect measurement as incomplete', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const scenario = await createReviewedAttributeScenario(prisma);

    const response = await getResults(president.token, scenario.semesterCode);

    const row = attributeResultsResponseSchema
      .parse(response.body)
      .results.find((item) => item.attributeId === scenario.attributeId);
    expect(row?.indirectAchievement).toBeNull();
    expect(row?.incomplete).toBe(true);
    expect(row?.combinedAchievement).toBe(row?.directAchievement);
  }, 5_000);

  it('shows the original values of a stored result after a parameter change', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const scenario = await createReviewedAttributeScenario(prisma);
    const first = await getResults(member.token, scenario.semesterCode);

    await prisma.parameter.updateMany({ where: { key: 'PESO_DIRECTA' }, data: { value: 50 } });
    await prisma.parameter.updateMany({ where: { key: 'PESO_INDIRECTA' }, data: { value: 50 } });
    const second = await getResults(member.token, scenario.semesterCode);

    expect(second.status).toBe(200);
    expect(second.body.version).toBe(1);
    expect(second.body.results).toEqual(first.body.results);
    expect(second.body.results[0].parametersSnapshot.weights).toMatchObject({
      direct: 70,
      indirect: 30,
    });
  }, 5_000);

  it('returns version 0 and no results when the semester has no measurements', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const semester = await prisma.semester.create({
      data: {
        code: '2031-I',
        startDate: new Date('2031-03-01'),
        endDate: new Date('2031-07-31'),
        createdBy: 'seed',
      },
    });

    const response = await getResults(member.token, semester.code);

    expect(response.status).toBe(200);
    const body = attributeResultsResponseSchema.parse(response.body);
    expect(body).toMatchObject({ version: 0, results: [], calculatedAt: null });
    expect(await prisma.attributeResult.count({ where: { semesterId: semester.id } })).toBe(0);
  }, 5_000);

  it('returns 400 for a missing, malformed, oversized or unknown query', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const auth = { Authorization: `Bearer ${member.token}` };

    const missing = await request(app).get('/results/graduate-attributes').set(auth);
    const malformed = await getResults(member.token, '2026-III');
    const oversized = await getResults(member.token, `2026-I${'x'.repeat(500)}`);
    const unknown = await request(app)
      .get('/results/graduate-attributes')
      .query({ semester: '2026-I', extra: '1' })
      .set(auth);

    for (const response of [missing, malformed, oversized, unknown]) {
      expect(response.status).toBe(400);
    }
  }, 5_000);

  it('returns 401 without token and 403 without resultado.ver', async () => {
    const unauthenticated = await request(app)
      .get('/results/graduate-attributes')
      .query({ semester: '2026-I' });
    expect(unauthenticated.status).toBe(401);

    const withoutRole = await createActor([]);
    const teacher = await createActor(['TEACHER']);
    for (const actor of [withoutRole, teacher]) {
      const forbidden = await getResults(actor.token, '2026-I');
      expect(forbidden.status).toBe(403);
    }
    const denied = await prisma.auditLog.findFirst({
      where: { actor: withoutRole.user.id, action: 'ACCESS_DENIED' },
    });
    expect(denied).not.toBeNull();
  }, 5_000);

  it('returns 404 for an unknown semester', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const response = await getResults(member.token, '2099-II');

    expect(response.status).toBe(404);
  }, 5_000);

  it('persists a single version when 5 first reads arrive at once', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    for (let round = 0; round < 3; round++) {
      const scenario = await createReviewedAttributeScenario(prisma);

      const responses = await Promise.all(
        Array.from({ length: 5 }, () => getResults(member.token, scenario.semesterCode)),
      );

      for (const response of responses) {
        expect(response.status).toBe(200);
        expect(response.body.version).toBe(1);
        expect(response.body.results).toEqual(responses[0]?.body.results);
      }
      expect(
        await prisma.attributeResult.count({ where: { semesterId: scenario.semesterId } }),
      ).toBe(responses[0]?.body.results.length);
    }
  }, 5_000);
});
