import { randomUUID } from 'node:crypto';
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

describe('GET /improvement-plans/:id/annex-4/pdf (PostgreSQL real, HU-068, T-068-08)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-improvement-annex-4',
  });
  const emailSender = new InMemoryEmailSender();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(unitOfWork);
  let capturedHtml = '';

  const fakePdfGenerator: PdfGenerator = {
    async render(input) {
      capturedHtml = input.html;
      return Buffer.from('%PDF-1.4\n%test\n');
    },
    async close() {
      // Sin recursos que liberar en prueba.
    },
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
    capturedHtml = '';
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  async function createPlanWithActions(actionCount: number) {
    const scenario = await createImprovementScenario(prisma);
    const planId = await createImprovementPlanFixture(prisma, scenario);
    const actionIds: string[] = [];
    for (let sequence = 1; sequence <= actionCount; sequence += 1) {
      actionIds.push(
        await createImprovementActionFixture(
          prisma,
          scenario,
          sequence,
          {},
          { status: 'APPROVED', planId },
        ),
      );
    }
    return { scenario, planId, actionIds };
  }

  it('returns the annex 4 pdf for a plan with 5 actions and audits the download', async () => {
    await createPublishedOfficialTemplateFixture(prisma, 'FO-04');
    const presidente = await createActor(['COMMITTEE_PRESIDENT']);
    const { planId, actionIds } = await createPlanWithActions(5);
    await prisma.actionFollowUp.create({
      data: {
        actionId: actionIds[0]!,
        progressPercent: 40,
        comment: 'Avance parcial',
        createdBy: 'seed',
        evidences: { create: [{ url: 'https://example.com/evidencia-1', description: 'Acta' }] },
      },
    });

    const response = await request(app)
      .get(`/improvement-plans/${planId}/annex-4/pdf`)
      .set('Authorization', presidente.authHeader);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/pdf');
    expect(response.headers['content-disposition']).toContain('attachment; filename="');
    expect(response.headers['cache-control']).toContain('no-store');

    const oeColumns = capturedHtml.match(/>OEP\d</g) ?? [];
    expect(oeColumns).toHaveLength(2);
    expect(capturedHtml.match(/AM-EPIS|AM-/g)?.length ?? 0).toBeGreaterThanOrEqual(5);
    expect(capturedHtml).toContain('2027-I y 2027-II');
    expect(capturedHtml).toContain('Acta (https://example.com/evidencia-1)');
    expect(capturedHtml).toContain('Aprobada');
    expect(capturedHtml).toContain('Pendiente');
    expect(capturedHtml).not.toContain('{{');

    const downloadAudit = await prisma.auditLog.findFirst({
      where: {
        entity: 'ImprovementPlan',
        entityId: planId,
        action: 'DOWNLOAD',
        actor: presidente.user.id,
      },
    });
    expect(downloadAudit).not.toBeNull();
  }, 5_000);

  it('returns 400 for an oversized id or an unknown query parameter', async () => {
    const presidente = await createActor(['COMMITTEE_PRESIDENT']);

    const longId = await request(app)
      .get(`/improvement-plans/${'x'.repeat(65)}/annex-4/pdf`)
      .set('Authorization', presidente.authHeader);
    const withQuery = await request(app)
      .get(`/improvement-plans/plan-1/annex-4/pdf?page=2`)
      .set('Authorization', presidente.authHeader);

    expect(longId.status).toBe(400);
    expect(withQuery.status).toBe(400);
  }, 5_000);

  it('returns 401 unauthenticated and 403 without documento.descargar', async () => {
    const outsider = await createActor([]);

    const unauthenticated = await request(app).get('/improvement-plans/plan-1/annex-4/pdf');
    expect(unauthenticated.status).toBe(401);

    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'get',
      path: '/improvement-plans/plan-1/annex-4/pdf',
      authHeader: outsider.authHeader,
      actorId: outsider.user.id,
      expectedPermission: 'documento.descargar',
    });
  }, 5_000);

  it('returns 404 for an unknown plan and 409 when FO-04 has no published version', async () => {
    const presidente = await createActor(['COMMITTEE_PRESIDENT']);
    const { planId } = await createPlanWithActions(1);

    const notFound = await request(app)
      .get(`/improvement-plans/${randomUUID()}/annex-4/pdf`)
      .set('Authorization', presidente.authHeader);
    const noTemplate = await request(app)
      .get(`/improvement-plans/${planId}/annex-4/pdf`)
      .set('Authorization', presidente.authHeader);

    expect(notFound.status).toBe(404);
    expect(noTemplate.status).toBe(409);
  }, 5_000);
});
