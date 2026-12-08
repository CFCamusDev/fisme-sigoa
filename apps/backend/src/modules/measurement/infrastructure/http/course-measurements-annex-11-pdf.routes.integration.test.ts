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
  createMeasurementScenarioFixture,
  createReviewedMeasurementFixture,
} from '../../../../test/factories/course-measurements.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';
import { OFFICIAL_TEMPLATES } from '../../../templates/infrastructure/prisma/seed/template-seed-data.js';

describe('GET /measurements/:id/annex-11/pdf (PostgreSQL real, HU-060, T-060-16)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-measurement-annex-11-pdf',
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
    emailSender.clear();
    await seedAuthorizationFast(prisma);
  });

  async function createActor(role: 'TEACHER' | 'COMMITTEE_PRESIDENT' | null) {
    return createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: role ? [role] : [],
    });
  }

  async function seedPublishedFo11() {
    const definition = OFFICIAL_TEMPLATES.find((template) => template.code === 'FO-11');
    if (!definition) {
      throw new Error('La plantilla oficial FO-11 no está en el catálogo de semillas.');
    }
    const created = await prisma.template.create({
      data: {
        code: definition.code,
        name: definition.name,
        type: definition.type,
        variables: definition.variables.map(({ key, label }) => ({ key, label })),
        createdBy: 'SEED',
      },
    });
    await prisma.templateVersion.create({
      data: {
        templateId: created.id,
        number: 1,
        status: 'PUBLISHED',
        content: definition.content,
        createdBy: 'SEED',
        publishedBy: 'SEED',
        publishedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    });
  }

  it('returns a PDF with the student records and the indirect row and audits DOWNLOAD', async () => {
    await seedPublishedFo11();
    const teacher = await createActor('TEACHER');
    const fixture = await createReviewedMeasurementFixture(prisma, {
      teacherId: teacher.user.id,
      evaluated: 4,
      achieved: 3,
      notEvaluated: 1,
    });

    const response = await request(app)
      .get(`/measurements/${fixture.measurementId}/annex-11/pdf`)
      .set('Authorization', teacher.authHeader);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toContain('application/pdf');
    expect(response.headers['content-disposition']).toContain('attachment; filename="');
    expect(response.headers['cache-control']).toContain('no-store');

    expect(capturedHtml).toContain('ID01');
    expect(capturedHtml).toContain('75 %');
    expect(capturedHtml).toContain('Sin medición indirecta registrada');
    expect(capturedHtml).toContain('No evaluado (No entregó)');
    const students = await prisma.student.findMany({
      where: { id: { in: [...fixture.studentIds] } },
    });
    expect(students).toHaveLength(5);
    for (const student of students) {
      expect(capturedHtml).toContain(student.fullName);
    }
    expect(capturedHtml).not.toContain('{{');

    const downloadAudit = await prisma.auditLog.findFirst({
      where: {
        entity: 'CourseMeasurement',
        entityId: fixture.measurementId,
        action: 'DOWNLOAD',
        actor: teacher.user.id,
      },
    });
    expect(downloadAudit).not.toBeNull();
  }, 5_000);

  it('returns 400 for an oversized id or an unknown query parameter', async () => {
    const teacher = await createActor('TEACHER');
    const fixture = await createReviewedMeasurementFixture(prisma, {
      teacherId: teacher.user.id,
      evaluated: 1,
      achieved: 1,
    });

    const longId = await request(app)
      .get(`/measurements/${'x'.repeat(65)}/annex-11/pdf`)
      .set('Authorization', teacher.authHeader);
    const withQuery = await request(app)
      .get(`/measurements/${fixture.measurementId}/annex-11/pdf?page=2`)
      .set('Authorization', teacher.authHeader);

    expect(longId.status).toBe(400);
    expect(withQuery.status).toBe(400);
  }, 5_000);

  it('returns 401 unauthenticated and 403 without permission or for a course that is not the own one', async () => {
    const teacher = await createActor('TEACHER');
    const otherTeacher = await createActor('TEACHER');
    const outsider = await createActor(null);
    const fixture = await createReviewedMeasurementFixture(prisma, {
      teacherId: teacher.user.id,
      evaluated: 1,
      achieved: 1,
    });
    const url = `/measurements/${fixture.measurementId}/annex-11/pdf`;

    const unauthenticated = await request(app).get(url);
    const noPermission = await request(app).get(url).set('Authorization', outsider.authHeader);
    const notOwner = await request(app).get(url).set('Authorization', otherTeacher.authHeader);

    expect(unauthenticated.status).toBe(401);
    expect(noPermission.status).toBe(403);
    expect(notOwner.status).toBe(403);
    expect(
      await prisma.auditLog.count({
        where: { entityId: fixture.measurementId, action: 'DOWNLOAD' },
      }),
    ).toBe(0);
  }, 5_000);

  it('returns 404 for an unknown measurement', async () => {
    const president = await createActor('COMMITTEE_PRESIDENT');

    const response = await request(app)
      .get('/measurements/unknown-measurement/annex-11/pdf')
      .set('Authorization', president.authHeader);

    expect(response.status).toBe(404);
  }, 5_000);

  it('returns 409 when FO-11 has no published version or the measurement is not reviewed', async () => {
    const teacher = await createActor('TEACHER');
    const reviewed = await createReviewedMeasurementFixture(prisma, {
      teacherId: teacher.user.id,
      evaluated: 1,
      achieved: 1,
    });
    const inProgress = await createMeasurementScenarioFixture(prisma, {
      teacherId: teacher.user.id,
    });

    const withoutTemplate = await request(app)
      .get(`/measurements/${reviewed.measurementId}/annex-11/pdf`)
      .set('Authorization', teacher.authHeader);
    await seedPublishedFo11();
    const notReviewed = await request(app)
      .get(`/measurements/${inProgress.measurement.id}/annex-11/pdf`)
      .set('Authorization', teacher.authHeader);

    expect(withoutTemplate.status).toBe(409);
    expect(notReviewed.status).toBe(409);
  }, 5_000);
});
