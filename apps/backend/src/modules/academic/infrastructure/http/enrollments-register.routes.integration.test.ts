import { enrollmentSchema, STUDENT_FULL_NAME_MAX } from '@sigoa/shared';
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
import {
  createEnrollmentFixture,
  createStudentFixture,
} from '../../../../test/factories/students.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('POST /course-offerings/:id/enrollments (PostgreSQL real, HU-052, INC-2)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-enrollments-register',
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

  it('registers a student without dni or email (incomplete but valid) and omits personal data', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const offering = await createCourseOfferingFixture(prisma);

    const res = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({
        code: ' tst-2001 ',
        fullName: 'Estudiante 2001 Prueba',
      });

    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    const dto = enrollmentSchema.parse(res.body);
    expect(dto.student.code).toBe('TST-2001');
    expect(dto.status).toBe('ACTIVE');
    expect(dto.suggestedNotEvaluatedReason).toBeNull();
    expect(dto.student).not.toHaveProperty('dni');
    expect(dto.student).not.toHaveProperty('email');
  }, 5_000);

  it('reuses an existing student by code without overwriting master data', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const offering = await createCourseOfferingFixture(prisma);
    await createStudentFixture(prisma, {
      code: 'TST-2002',
      fullName: 'Estudiante 2002 Maestro',
      dni: '70002002',
      email: 'est2002@example.test',
    });

    const res = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({
        code: 'tst-2002',
        fullName: 'Otro Nombre Distinto',
      });

    expect(res.status).toBe(201);
    const dto = enrollmentSchema.parse(res.body);
    expect(dto.student.fullName).toBe('Estudiante 2002 Maestro');
  }, 5_000);

  it('returns 400 for 7-digit DNI, oversized fullName, or unknown fields', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const offering = await createCourseOfferingFixture(prisma);

    const badDni = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({
        code: 'TST-2003',
        fullName: 'Estudiante Prueba',
        dni: '1234567',
      });
    expect(badDni.status).toBe(400);

    const badName = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({
        code: 'TST-2004',
        fullName: 'A'.repeat(STUDENT_FULL_NAME_MAX + 1),
      });
    expect(badName.status).toBe(400);

    const unknownField = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({
        code: 'TST-2005',
        fullName: 'Estudiante Prueba',
        extra: 'hostil',
      });
    expect(unknownField.status).toBe(400);
  }, 5_000);

  it('returns 404 for missing offering and 409 for already enrolled or conflicting DNI', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const offering = await createCourseOfferingFixture(prisma);
    const existing = await createStudentFixture(prisma, {
      code: 'TST-2006',
      fullName: 'Estudiante 2006 Prueba',
      dni: '70002006',
    });
    await createEnrollmentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      studentId: existing.studentId,
    });

    const missingRes = await request(app)
      .post('/course-offerings/off-missing/enrollments')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ code: 'TST-2007', fullName: 'Estudiante 2007 Prueba' });
    expect(missingRes.status).toBe(404);

    const enrolledRes = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ code: 'TST-2006', fullName: 'Estudiante 2006 Prueba' });
    expect(enrolledRes.status).toBe(409);

    const dniConflictRes = await request(app)
      .post(`/course-offerings/${offering.courseOfferingId}/enrollments`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ code: 'TST-2008', fullName: 'Estudiante 2008 Prueba', dni: '70002006' });
    expect(dniConflictRes.status).toBe(409);
    expect(JSON.stringify(dniConflictRes.body)).not.toContain('TST-2006');
  }, 5_000);

  it('returns 403 when actor lacks academico.editar permission', async () => {
    const teacher = await createActor(['TEACHER']);
    const offering = await createCourseOfferingFixture(prisma);

    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'post',
      path: `/course-offerings/${offering.courseOfferingId}/enrollments`,
      authHeader: teacher.authHeader,
      actorId: teacher.user.id,
      expectedPermission: 'academico.editar',
      body: { code: 'TST-2009', fullName: 'Estudiante 2009 Prueba' },
    });
  }, 5_000);
});
