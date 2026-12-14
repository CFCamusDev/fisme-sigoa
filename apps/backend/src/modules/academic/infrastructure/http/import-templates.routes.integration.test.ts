import {
  COURSE_IMPORT_XLSX_MIME,
  ENROLLMENT_IMPORT_XLSX_MIME,
  importCoursesResponseSchema,
  importEnrollmentResponseSchema,
} from '@sigoa/shared';
import ExcelJS from 'exceljs';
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
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('Import downloaded templates HTTP integration (PostgreSQL real, HU-096, T-096-35)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-import-roundtrip',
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

  it('imports the downloaded courses template with one row and rejects altered structure', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-roundtrip',
    });

    const templateRes = await request(app)
      .get('/study-plans/courses/excel-template')
      .set('Authorization', `Bearer ${member.token}`)
      .responseType('blob');
    expect(templateRes.status).toBe(200);

    const templateBuffer = Buffer.isBuffer(templateRes.body)
      ? templateRes.body
      : Buffer.from(templateRes.body);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(templateBuffer as unknown as ArrayBuffer);
    workbook.getWorksheet('Cursos')!.getRow(2).values = [1, 'SI-101', 'Algoritmos', 4];
    const filledBuffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const importRes = await request(app)
      .post(`/study-plans/${studyPlanId}/courses/import?mode=confirm`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', COURSE_IMPORT_XLSX_MIME)
      .send(filledBuffer);
    expect(importRes.status).toBe(200);
    const dto = importCoursesResponseSchema.parse(importRes.body);
    expect(dto.importedCount).toBe(1);

    workbook.addWorksheet('Extra');
    const badBuffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const badRes = await request(app)
      .post(`/study-plans/${studyPlanId}/courses/import?mode=confirm`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', COURSE_IMPORT_XLSX_MIME)
      .send(badBuffer);
    expect(badRes.status).toBe(400);
  }, 5_000);

  it('imports the downloaded enrollment template with one row and rejects altered structure', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const offering = await createCourseOfferingFixture(prisma);

    const templateRes = await request(app)
      .get('/course-offerings/enrollments/excel-template')
      .set('Authorization', `Bearer ${member.token}`)
      .responseType('blob');
    expect(templateRes.status).toBe(200);

    const templateBuffer = Buffer.isBuffer(templateRes.body)
      ? templateRes.body
      : Buffer.from(templateRes.body);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(templateBuffer as unknown as ArrayBuffer);
    workbook.getWorksheet('Matrícula')!.getRow(2).values = [
      '2020001',
      'Pérez Gómez, Ana',
      '70000001',
      'ana@example.test',
    ];
    const filledBuffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const importRes = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments/import?mode=confirm`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', ENROLLMENT_IMPORT_XLSX_MIME)
      .send(filledBuffer);
    expect(importRes.status).toBe(200);
    const dto = importEnrollmentResponseSchema.parse(importRes.body);
    expect(dto.importedCount).toBe(1);

    workbook.addWorksheet('Extra');
    const badBuffer = Buffer.from(await workbook.xlsx.writeBuffer());
    const badRes = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments/import?mode=confirm`)
      .set('Authorization', `Bearer ${member.token}`)
      .set('Content-Type', ENROLLMENT_IMPORT_XLSX_MIME)
      .send(badBuffer);
    expect(badRes.status).toBe(400);
  }, 5_000);
});
