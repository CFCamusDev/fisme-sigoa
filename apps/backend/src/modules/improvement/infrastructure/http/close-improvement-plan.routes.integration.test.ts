import { improvementPlanSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import type { PdfGenerator } from '../../../../shared/pdf/pdf-generator.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import {
  createImprovementActionFixture,
  createImprovementPlanFixture,
  createImprovementScenario,
} from '../../../../test/factories/improvement-actions.js';
import { createPublishedOfficialTemplateFixture } from '../../../../test/factories/official-templates.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('POST /improvement-plans/:id/close (PostgreSQL real, HU-096, T-096-14)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-improvement-close-http',
  });
  const emailSender = new InMemoryEmailSender();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(unitOfWork);

  const fakePdfGenerator: PdfGenerator = {
    async render() {
      return Buffer.from('%PDF-1.4\n%test\n');
    },
    async close() {},
  };

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        env,
        unitOfWork,
        auditLogger: auditServices.auditLogger,
        dbProvider: unitOfWork,
        emailSender,
        pdfGenerator: fakePdfGenerator,
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const closePlan = (token: string, planId: string, body: Record<string, unknown> = {}) =>
    request(app)
      .post(`/improvement-plans/${planId}/close`)
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  it('closes an improvement plan', async () => {
    const president = await createActor(['QUALITY_COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const planId = await createImprovementPlanFixture(prisma, scenario, 'IN_FOLLOW_UP');
    await createImprovementActionFixture(prisma, scenario, 1, {}, { status: 'EVALUATED', planId });

    const response = await closePlan(president.token, planId);

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const dto = improvementPlanSchema.parse(response.body);
    expect(dto.status).toBe('CLOSED');

    const audits = await prisma.auditLog.findMany({
      where: { entity: 'ImprovementPlan', entityId: planId, action: 'STATE_CHANGE' },
      orderBy: { createdAt: 'desc' },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0]?.before).toMatchObject({ status: 'IN_FOLLOW_UP' });
    expect(audits[0]?.after).toMatchObject({ status: 'CLOSED' });
  }, 5_000);

  it('returns 409 when actions are pending', async () => {
    const president = await createActor(['QUALITY_COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const planId = await createImprovementPlanFixture(prisma, scenario, 'IN_FOLLOW_UP');
    await createImprovementActionFixture(prisma, scenario, 1, {}, { status: 'EVALUATED', planId });
    await createImprovementActionFixture(
      prisma,
      scenario,
      2,
      {},
      { status: 'IMPLEMENTED', planId },
    );

    const response = await closePlan(president.token, planId);

    expect(response.status).toBe(409);
    expect(response.body.error.message).toContain('Falta 1 acción por evaluar');
  }, 5_000);

  it('returns 409 when the plan is already closed', async () => {
    const president = await createActor(['QUALITY_COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const planId = await createImprovementPlanFixture(prisma, scenario, 'CLOSED');

    const response = await closePlan(president.token, planId);

    expect(response.status).toBe(409);
  }, 5_000);

  it('returns 409 when the plan is not in follow-up', async () => {
    const president = await createActor(['QUALITY_COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const planId = await createImprovementPlanFixture(prisma, scenario, 'APPROVED');

    const response = await closePlan(president.token, planId);

    expect(response.status).toBe(409);
  }, 5_000);

  it('returns 403 without plan_mejora.editar', async () => {
    const teacher = await createActor(['TEACHER']);
    const scenario = await createImprovementScenario(prisma);
    const planId = await createImprovementPlanFixture(prisma, scenario, 'IN_FOLLOW_UP');

    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'post',
      path: `/improvement-plans/${planId}/close`,
      authHeader: teacher.authHeader,
      actorId: teacher.user.id,
      expectedPermission: 'plan_mejora.editar',
      body: {},
    });
  }, 5_000);

  it('returns 401 without a session', async () => {
    const response = await request(app).post('/improvement-plans/plan-1/close').send({});
    expect(response.status).toBe(401);
  }, 5_000);

  it('returns 400 for unknown body fields', async () => {
    const president = await createActor(['QUALITY_COMMITTEE_PRESIDENT']);
    const response = await closePlan(president.token, 'plan-1', { extra: true });
    expect(response.status).toBe(400);
  }, 5_000);

  it('returns 400 for an oversized id', async () => {
    const president = await createActor(['QUALITY_COMMITTEE_PRESIDENT']);
    const response = await closePlan(president.token, 'a'.repeat(65));
    expect(response.status).toBe(400);
  }, 5_000);

  it('keeps the closed plan immutable', async () => {
    const president = await createActor(['QUALITY_COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const planId = await createImprovementPlanFixture(prisma, scenario, 'CLOSED');
    const resolution = await prisma.resolution.create({
      data: {
        type: 'IMPROVEMENT_PLAN',
        number: 'RD-PM-99/2027',
        issuedOn: new Date('2027-04-01T00:00:00.000Z'),
        status: 'REGISTERED',
        createdBy: 'seed',
      },
    });

    const submitResponse = await request(app)
      .post(`/improvement-plans/${planId}/approval`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({ resolutionId: resolution.id });

    expect(submitResponse.status).toBe(409);
  }, 5_000);

  it('downloads the annex of a closed plan', async () => {
    const president = await createActor(['QUALITY_COMMITTEE_PRESIDENT']);
    const scenario = await createImprovementScenario(prisma);
    const planId = await createImprovementPlanFixture(prisma, scenario, 'CLOSED');
    await createImprovementActionFixture(prisma, scenario, 1, {}, { status: 'EVALUATED', planId });
    await createPublishedOfficialTemplateFixture(prisma, { code: 'ANEXO-4' });

    const response = await request(app)
      .get(`/improvement-plans/${planId}/annex-4/pdf`)
      .set('Authorization', `Bearer ${president.token}`);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/pdf');
  }, 5_000);
});
