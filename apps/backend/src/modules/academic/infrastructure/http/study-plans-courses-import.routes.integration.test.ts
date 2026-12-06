import {
  COURSE_IMPORT_MAX_FILE_BYTES,
  COURSE_IMPORT_XLSX_MIME,
  importCoursesResponseSchema,
} from '@sigoa/shared';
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
import { buildWorkbookBuffer } from '../../../../test/factories/xlsx-workbook.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';
import { COURSE_IMPORT_HEADERS } from '../excel/exceljs-course-import-file-reader.js';

describe('POST /study-plans/:id/courses/import (PostgreSQL real, HU-050, T-050-17)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-courses-import',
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

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  it('returns the preview with valid and invalid rows', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-import-preview',
    });
    const buffer = await buildWorkbookBuffer(COURSE_IMPORT_HEADERS, [
      [1, 'SI-101', 'Algoritmos', 4],
      [15, 'SI-102', 'Ciclo fuera de rango', 3],
    ]);

    const res = await request(app)
      .post(`/study-plans/${studyPlanId}/courses/import?mode=preview`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', COURSE_IMPORT_XLSX_MIME)
      .send(buffer);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const dto = importCoursesResponseSchema.parse(res.body);
    expect(dto).toMatchObject({
      mode: 'preview',
      validCount: 1,
      invalidCount: 1,
      importedCount: 0,
    });

    const count = await prisma.course.count({ where: { studyPlanId } });
    expect(count).toBe(0);
  }, 5_000);

  it('confirms an import that includes an invalid row and reports it as rejected', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-import-confirm',
    });
    const buffer = await buildWorkbookBuffer(COURSE_IMPORT_HEADERS, [
      [1, 'si-101', 'Algoritmos', 4],
      [99, 'SI-102', 'Invalido', 3],
    ]);

    const res = await request(app)
      .post(`/study-plans/${studyPlanId}/courses/import?mode=confirm`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', COURSE_IMPORT_XLSX_MIME)
      .send(buffer);

    expect(res.status).toBe(201);
    const dto = importCoursesResponseSchema.parse(res.body);
    expect(dto).toMatchObject({
      mode: 'confirm',
      validCount: 1,
      invalidCount: 1,
      importedCount: 1,
    });

    const courses = await prisma.course.findMany({ where: { studyPlanId } });
    expect(courses.map((c) => c.code)).toEqual(['SI-101']);

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'CourseImport', entityId: studyPlanId },
    });
    expect(audit?.action).toBe('CREATE');
  }, 5_000);

  it('previews a file with an empty row as ignored', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-import-empty-row',
    });
    const buffer = await buildWorkbookBuffer(COURSE_IMPORT_HEADERS, [
      [null, null, null, null],
      [1, 'SI-101', 'Algoritmos', 4],
    ]);

    const res = await request(app)
      .post(`/study-plans/${studyPlanId}/courses/import?mode=preview`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', COURSE_IMPORT_XLSX_MIME)
      .send(buffer);

    expect(res.status).toBe(200);
    const dto = importCoursesResponseSchema.parse(res.body);
    expect(dto.validCount).toBe(1);
    expect(dto.rows).toHaveLength(1);
  }, 5_000);

  it('previews a file with 501 rows as 400', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-import-501',
    });
    const rows = Array.from({ length: 501 }, (_, i) => [1, `SI-${100 + i}`, `Curso ${i}`, 3]);
    const buffer = await buildWorkbookBuffer(COURSE_IMPORT_HEADERS, rows);

    const res = await request(app)
      .post(`/study-plans/${studyPlanId}/courses/import?mode=preview`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', COURSE_IMPORT_XLSX_MIME)
      .send(buffer);

    expect(res.status).toBe(400);
  }, 5_000);

  it('returns 400 for missing mode, empty body, non-xlsx body, and wrong template', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-import-400',
    });
    const validBuffer = await buildWorkbookBuffer(COURSE_IMPORT_HEADERS, [
      [1, 'SI-101', 'Algoritmos', 4],
    ]);

    const missingModeRes = await request(app)
      .post(`/study-plans/${studyPlanId}/courses/import`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', COURSE_IMPORT_XLSX_MIME)
      .send(validBuffer);
    expect(missingModeRes.status).toBe(400);

    const emptyBodyRes = await request(app)
      .post(`/study-plans/${studyPlanId}/courses/import?mode=preview`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', COURSE_IMPORT_XLSX_MIME)
      .send(Buffer.alloc(0));
    expect(emptyBodyRes.status).toBe(400);

    const nonXlsxRes = await request(app)
      .post(`/study-plans/${studyPlanId}/courses/import?mode=preview`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', COURSE_IMPORT_XLSX_MIME)
      .send(Buffer.from('plain-text-not-xlsx'));
    expect(nonXlsxRes.status).toBe(400);

    const wrongHeadersBuffer = await buildWorkbookBuffer(['A', 'B', 'C', 'D'], [[1, 'X', 'Y', 2]]);
    const wrongTemplateRes = await request(app)
      .post(`/study-plans/${studyPlanId}/courses/import?mode=preview`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', COURSE_IMPORT_XLSX_MIME)
      .send(wrongHeadersBuffer);
    expect(wrongTemplateRes.status).toBe(400);
  }, 5_000);

  it('returns 403 without academico.importar', async () => {
    const unauthorized = await createActor([]);

    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'post',
      path: '/study-plans/sp-1/courses/import?mode=preview',
      authHeader: `Bearer ${unauthorized.token}`,
      actorId: unauthorized.user.id,
      expectedPermission: 'academico.importar',
    });
  }, 5_000);

  it('returns 404 for an unknown plan', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const buffer = await buildWorkbookBuffer(COURSE_IMPORT_HEADERS, [
      [1, 'SI-101', 'Algoritmos', 4],
    ]);

    const res = await request(app)
      .post('/study-plans/unknown-plan/courses/import?mode=preview')
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', COURSE_IMPORT_XLSX_MIME)
      .send(buffer);

    expect(res.status).toBe(404);
  }, 5_000);

  it('returns 413 when file exceeds 2 MiB', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-import-413',
    });
    const oversized = Buffer.alloc(COURSE_IMPORT_MAX_FILE_BYTES + 1, 0x50);
    oversized[0] = 0x50;
    oversized[1] = 0x4b;
    oversized[2] = 0x03;
    oversized[3] = 0x04;

    const res = await request(app)
      .post(`/study-plans/${studyPlanId}/courses/import?mode=preview`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', COURSE_IMPORT_XLSX_MIME)
      .send(oversized);

    expect(res.status).toBe(413);
  }, 5_000);
});
