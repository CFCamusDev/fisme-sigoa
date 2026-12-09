import {
  ENROLLMENT_ID_MAX_LENGTH,
  ENROLLMENT_IMPORT_MAX_ROWS,
  ENROLLMENT_IMPORT_XLSX_MIME,
  importEnrollmentResponseSchema,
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
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import { createStudentFixture } from '../../../../test/factories/students.js';
import { buildWorkbookBuffer } from '../../../../test/factories/xlsx-workbook.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';
import { ENROLLMENT_IMPORT_HEADERS } from '../excel/exceljs-enrollment-import-file-reader.js';

describe('POST /course-offerings/:id/enrollments/import (PostgreSQL real, HU-052, T-052-19)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-enrollments-import',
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

  it('reuses existing students by code and creates new ones in preview and confirm', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const offering = await createCourseOfferingFixture(prisma);
    await createStudentFixture(prisma, {
      code: 'TST-3001',
      fullName: 'Estudiante 3001 Maestro',
      dni: '80003001',
      email: 'est3001@example.test',
    });

    const buffer = await buildWorkbookBuffer(ENROLLMENT_IMPORT_HEADERS, [
      ['tst-3001', 'Otro Nombre', '', ''],
      ['TST-3002', 'Estudiante 3002 Nuevo', '80003002', 'est3002@example.test'],
    ]);

    const previewRes = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments/import?mode=preview`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', ENROLLMENT_IMPORT_XLSX_MIME)
      .send(buffer);

    expect(previewRes.status).toBe(200);
    expect(previewRes.headers['cache-control']).toBe('no-store');
    const previewDto = importEnrollmentResponseSchema.parse(previewRes.body);
    expect(previewDto.importedCount).toBe(0);
    expect(previewDto.createdStudentsCount).toBe(1);
    expect(previewDto.reusedStudentsCount).toBe(1);
    expect(previewDto.rows[1]).not.toHaveProperty('dni');
    expect(previewDto.rows[1]).not.toHaveProperty('email');

    const confirmRes = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments/import?mode=confirm`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', ENROLLMENT_IMPORT_XLSX_MIME)
      .send(buffer);

    expect(confirmRes.status).toBe(201);
    const confirmDto = importEnrollmentResponseSchema.parse(confirmRes.body);
    expect(confirmDto.importedCount).toBe(2);
    expect(confirmDto.createdStudentsCount).toBe(1);
    expect(confirmDto.reusedStudentsCount).toBe(1);
  }, 5_000);

  it('handles header-only file as incomplete but valid in preview and 422 in confirm', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const offering = await createCourseOfferingFixture(prisma);
    const headerOnlyBuffer = await buildWorkbookBuffer(ENROLLMENT_IMPORT_HEADERS, []);

    const previewRes = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments/import?mode=preview`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', ENROLLMENT_IMPORT_XLSX_MIME)
      .send(headerOnlyBuffer);
    expect(previewRes.status).toBe(200);
    expect(importEnrollmentResponseSchema.parse(previewRes.body).validCount).toBe(0);

    const confirmRes = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments/import?mode=confirm`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', ENROLLMENT_IMPORT_XLSX_MIME)
      .send(headerOnlyBuffer);
    expect(confirmRes.status).toBe(400);
  }, 5_000);

  it('returns 400 for invalid mode, oversized id, non-excel payload, empty body, or too many rows', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const offering = await createCourseOfferingFixture(prisma);
    const validBuffer = await buildWorkbookBuffer(ENROLLMENT_IMPORT_HEADERS, [
      ['TST-3010', 'Estudiante 3010 Prueba', '', ''],
    ]);

    const badMode = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments/import?mode=other`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', ENROLLMENT_IMPORT_XLSX_MIME)
      .send(validBuffer);
    expect(badMode.status).toBe(400);

    const oversizedId = 'x'.repeat(ENROLLMENT_ID_MAX_LENGTH + 1);
    const badId = await request(app)
      .post(`/course-offerings/${oversizedId}/enrollments/import?mode=preview`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', ENROLLMENT_IMPORT_XLSX_MIME)
      .send(validBuffer);
    expect(badId.status).toBe(400);

    const notExcel = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments/import?mode=preview`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', ENROLLMENT_IMPORT_XLSX_MIME)
      .send(Buffer.from('plain-text-not-xlsx'));
    expect(notExcel.status).toBe(400);

    const emptyBody = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments/import?mode=preview`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', ENROLLMENT_IMPORT_XLSX_MIME)
      .send(Buffer.alloc(0));
    expect(emptyBody.status).toBe(400);

    const tooManyBuffer = await buildWorkbookBuffer(
      ENROLLMENT_IMPORT_HEADERS,
      Array.from({ length: ENROLLMENT_IMPORT_MAX_ROWS + 1 }, (_, i) => [
        `TST-${String(i + 1).padStart(4, '0')}`,
        `Estudiante ${i + 1} Prueba`,
        '',
        '',
      ]),
    );
    const tooMany = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments/import?mode=preview`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', ENROLLMENT_IMPORT_XLSX_MIME)
      .send(tooManyBuffer);
    expect(tooMany.status).toBe(400);
  }, 5_000);

  it('returns 404 when offering does not exist and 403 without permission', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const teacher = await createActor(['TEACHER']);
    const validBuffer = await buildWorkbookBuffer(ENROLLMENT_IMPORT_HEADERS, [
      ['TST-3020', 'Estudiante 3020 Prueba', '', ''],
    ]);

    const notFoundRes = await request(app)
      .post('/course-offerings/off-missing/enrollments/import?mode=preview')
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', ENROLLMENT_IMPORT_XLSX_MIME)
      .send(validBuffer);
    expect(notFoundRes.status).toBe(404);

    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'post',
      path: '/course-offerings/off-1/enrollments/import?mode=preview',
      authHeader: teacher.authHeader,
      actorId: teacher.user.id,
      expectedPermission: 'academico.importar',
    });
  }, 5_000);
});
