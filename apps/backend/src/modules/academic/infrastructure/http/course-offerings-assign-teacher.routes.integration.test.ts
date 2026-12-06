import { courseOfferingSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import {
  createCourseOfferingFixture,
  createTeacherFixture,
} from '../../../../test/factories/course-offerings.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('PATCH /course-offerings/:id/teacher (PostgreSQL real, HU-051, T-051-19)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-offerings-assign',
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

  it('assigns and reassigns the teacher with UPDATE audit and is idempotent', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const teacher1 = await createTeacherFixture(prisma, {
      names: 'Ana',
      firstSurname: 'Torres',
      secondSurname: null,
    });
    const teacher2 = await createTeacherFixture(prisma, {
      names: 'Carlos',
      firstSurname: 'Mendoza',
      secondSurname: 'Ruiz',
    });
    const { courseOfferingId } = await createCourseOfferingFixture(prisma, {
      teacherId: teacher1.teacherId,
    });

    const reassigned = await request(app)
      .patch(`/course-offerings/${courseOfferingId}/teacher`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({ teacherId: teacher2.teacherId });

    expect(reassigned.status).toBe(200);
    expect(reassigned.headers['cache-control']).toBe('no-store');
    const dto = courseOfferingSchema.parse(reassigned.body);
    expect(dto.teacher).toEqual({ id: teacher2.teacherId, fullName: teacher2.fullName });

    const audits = await prisma.auditLog.findMany({
      where: { action: 'UPDATE', entity: 'CourseOffering', entityId: courseOfferingId },
      orderBy: { sequence: 'asc' },
    });
    expect(audits).toHaveLength(1);
    expect(audits[0]?.before).toEqual({ teacherId: teacher1.teacherId });
    expect(audits[0]?.after).toEqual({ teacherId: teacher2.teacherId });

    const idempotent = await request(app)
      .patch(`/course-offerings/${courseOfferingId}/teacher`)
      .set('Authorization', `Bearer ${president.token}`)
      .send({ teacherId: teacher2.teacherId });
    expect(idempotent.status).toBe(200);

    const auditsAfter = await prisma.auditLog.count({
      where: { action: 'UPDATE', entity: 'CourseOffering', entityId: courseOfferingId },
    });
    expect(auditsAfter).toBe(1);
  }, 5_000);

  it('rejects invalid params and body with 400', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const longId = await request(app)
      .patch(`/course-offerings/${'a'.repeat(65)}/teacher`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ teacherId: 't-1' });
    expect(longId.status).toBe(400);

    const unknownField = await request(app)
      .patch('/course-offerings/off-1/teacher')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ teacherId: 't-1', extra: 1 });
    expect(unknownField.status).toBe(400);
  }, 5_000);

  it('returns 403 when lacking academico.editar including TEACHER with own scope', async () => {
    const actorWithoutPerm = await createActor([]);
    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'patch',
      path: '/course-offerings/off-1/teacher',
      authHeader: actorWithoutPerm.authHeader,
      actorId: actorWithoutPerm.user.id,
      expectedPermission: 'academico.editar',
      body: { teacherId: 't-1' },
    });

    const teacher = await createActor(['TEACHER']);
    const res = await request(app)
      .patch('/course-offerings/off-1/teacher')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ teacherId: 't-1' });
    expect(res.status).toBe(403);
  }, 5_000);

  it('returns 404 when offering does not exist and 422 when teacher is not assignable', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const teacher = await createTeacherFixture(prisma);
    const nonTeacher = await createTeacherFixture(prisma, {
      status: 'INACTIVE',
      roleCode: 'TEACHER',
    });
    const { courseOfferingId } = await createCourseOfferingFixture(prisma);

    const missing = await request(app)
      .patch('/course-offerings/missing-offering/teacher')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ teacherId: teacher.teacherId });
    expect(missing.status).toBe(404);

    const invalidTeacher = await request(app)
      .patch(`/course-offerings/${courseOfferingId}/teacher`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ teacherId: nonTeacher.teacherId });
    expect(invalidTeacher.status).toBe(422);
  }, 5_000);
});
