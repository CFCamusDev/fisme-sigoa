import { ENROLLMENT_ID_MAX_LENGTH, enrollmentSchema } from '@sigoa/shared';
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

describe('PATCH /enrollments/:id/status (PostgreSQL real, HU-052, T-052-20)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-enrollments-status',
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

  it('returns the disabled status with the suggested reason without personal data', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const offering = await createCourseOfferingFixture(prisma);
    const student = await createStudentFixture(prisma, {
      code: 'TST-4001',
      fullName: 'Estudiante 4001 Prueba',
      dni: '90004001',
      email: 'est4001@example.test',
    });
    const enrollment = await createEnrollmentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      studentId: student.studentId,
      status: 'ACTIVE',
    });

    const disableRes = await request(app)
      .patch(`/enrollments/${enrollment.enrollmentId}/status`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ status: 'DISABLED' });

    expect(disableRes.status).toBe(200);
    expect(disableRes.headers['cache-control']).toBe('no-store');
    const disabledDto = enrollmentSchema.parse(disableRes.body);
    expect(disabledDto.status).toBe('DISABLED');
    expect(disabledDto.suggestedNotEvaluatedReason).toBe('DISABLED');
    expect(disabledDto.student).not.toHaveProperty('dni');
    expect(disabledDto.student).not.toHaveProperty('email');

    const idempotentRes = await request(app)
      .patch(`/enrollments/${enrollment.enrollmentId}/status`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ status: 'DISABLED' });
    expect(idempotentRes.status).toBe(200);

    const enableRes = await request(app)
      .patch(`/enrollments/${enrollment.enrollmentId}/status`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ status: 'ACTIVE' });
    expect(enableRes.status).toBe(200);
    const enabledDto = enrollmentSchema.parse(enableRes.body);
    expect(enabledDto.status).toBe('ACTIVE');
    expect(enabledDto.suggestedNotEvaluatedReason).toBeNull();

    const audits = await prisma.auditLog.findMany({
      where: { entity: 'Enrollment', entityId: enrollment.enrollmentId, action: 'UPDATE' },
    });
    expect(audits).toHaveLength(2);
  }, 5_000);

  it('returns 400 for invalid status, unknown field, oversized id, or empty body', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const enrollment = await createEnrollmentFixture(prisma);

    const badStatus = await request(app)
      .patch(`/enrollments/${enrollment.enrollmentId}/status`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ status: 'INACTIVE' });
    expect(badStatus.status).toBe(400);

    const unknownField = await request(app)
      .patch(`/enrollments/${enrollment.enrollmentId}/status`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ status: 'DISABLED', extra: 'hostil' });
    expect(unknownField.status).toBe(400);

    const oversizedId = 'x'.repeat(ENROLLMENT_ID_MAX_LENGTH + 1);
    const badId = await request(app)
      .patch(`/enrollments/${oversizedId}/status`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ status: 'DISABLED' });
    expect(badId.status).toBe(400);

    const emptyBody = await request(app)
      .patch(`/enrollments/${enrollment.enrollmentId}/status`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({});
    expect(emptyBody.status).toBe(400);
  }, 5_000);

  it('returns 404 when enrollment does not exist and 403 without permission', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const teacher = await createActor(['TEACHER']);

    const missingRes = await request(app)
      .patch('/enrollments/enr-missing/status')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ status: 'DISABLED' });
    expect(missingRes.status).toBe(404);

    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'patch',
      path: '/enrollments/enr-1/status',
      authHeader: teacher.authHeader,
      actorId: teacher.user.id,
      expectedPermission: 'academico.editar',
      body: { status: 'DISABLED' },
    });
  }, 5_000);
});
