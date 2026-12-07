import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import type { PdfGenerator } from '../../../../shared/pdf/pdf-generator.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createAlignmentMarkFixture,
  createAlignmentMatrixFixture,
} from '../../../../test/factories/alignment-matrices.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

const FO08_HTML = [
  '<!DOCTYPE html><html lang="es"><body>',
  '<table><thead><tr><th>Código</th><th data-repeat="attributes">{{attributes.code}}</th></tr></thead>',
  '<tbody><tr data-repeat="courses"><td>{{courses.code}}</td><td data-repeat="attributes">{{courses.mark}}</td></tr></tbody></table>',
  '</body></html>',
].join('\n');

describe('GET /alignment-matrices/:id/pdf (PostgreSQL real, HU-053)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-alignment-pdf',
  });

  const emailSender = new InMemoryEmailSender();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);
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
        unitOfWork: uow,
        auditLogger: auditServices.auditLogger,
        dbProvider: uow,
        env,
        emailSender,
        pdfGenerator: fakePdfGenerator,
      });
    },
  });

  beforeEach(async () => {
    capturedHtml = '';
    emailSender.clear();
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  async function seedPublishedFo08() {
    const created = await prisma.template.create({
      data: {
        code: 'FO-08',
        name: 'Anexo 8. Matriz de alineamiento',
        type: 'ANNEX',
        createdBy: 'SEED',
      },
    });
    await prisma.templateVersion.create({
      data: {
        templateId: created.id,
        number: 1,
        status: 'PUBLISHED',
        content: FO08_HTML,
        createdBy: 'SEED',
        publishedBy: 'SEED',
        publishedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    });
  }

  it('returns a PDF using published FO-08 and audits DOWNLOAD', async () => {
    await seedPublishedFo08();
    const member = await createActor(['COMMITTEE_MEMBER']);
    const fixture = await createAlignmentMatrixFixture(prisma, {
      programId: 'prog-http-pdf-1',
    });
    const course = await createCourseFixture(prisma, {
      studyPlanId: fixture.studyPlanId,
      code: 'SI-101',
      name: 'Algoritmos',
      credits: 4,
    });
    const firstAttr = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: fixture.catalogVersionId },
      orderBy: [{ order: 'asc' }],
    });
    await createAlignmentMarkFixture(prisma, {
      matrixId: fixture.matrixId,
      courseId: course.courseId,
      attributeId: firstAttr.id,
      mark: 'X',
    });

    const response = await request(app)
      .get(`/alignment-matrices/${fixture.matrixId}/pdf`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/pdf');
    expect(response.headers['content-disposition']).toContain('attachment; filename="');
    expect(capturedHtml).toContain('SI-101');
    expect(capturedHtml).toContain('<td>X</td>');

    const downloadAudit = await prisma.auditLog.findFirst({
      where: {
        entity: 'AlignmentMatrix',
        entityId: fixture.matrixId,
        action: 'DOWNLOAD',
        actor: member.user.id,
      },
    });
    expect(downloadAudit).not.toBeNull();
  }, 5_000);

  it('returns 409 when FO-08 has no published version', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const fixture = await createAlignmentMatrixFixture(prisma, {
      programId: 'prog-http-pdf-2',
    });

    const response = await request(app)
      .get(`/alignment-matrices/${fixture.matrixId}/pdf`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(response.status).toBe(409);
  }, 5_000);

  it('returns 400 on invalid id, 404 when missing, 401 unauthenticated and 403 without matriz.ver', async () => {
    const unauth = await request(app).get('/alignment-matrices/matrix-1/pdf');
    expect(unauth.status).toBe(401);

    const student = await createActor(['STUDENT']);
    const forbidden = await request(app)
      .get('/alignment-matrices/matrix-1/pdf')
      .set('Authorization', `Bearer ${student.token}`);
    expect(forbidden.status).toBe(403);

    const member = await createActor(['COMMITTEE_MEMBER']);
    const invalid = await request(app)
      .get(`/alignment-matrices/${'a'.repeat(65)}/pdf`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(invalid.status).toBe(400);

    const missing = await request(app)
      .get('/alignment-matrices/missing-matrix/pdf')
      .set('Authorization', `Bearer ${member.token}`);
    expect(missing.status).toBe(404);
  }, 5_000);
});
