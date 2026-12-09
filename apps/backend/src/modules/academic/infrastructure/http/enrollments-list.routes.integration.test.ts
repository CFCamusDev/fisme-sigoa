import { ENROLLMENT_LIST_PAGE_SIZE_MAX, enrollmentListResponseSchema } from '@sigoa/shared';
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

describe('GET /course-offerings/:id/enrollments (PostgreSQL real, HU-052, INC-1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-enrollments-list',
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

  it('returns the paginated enrollments ordered by fullName without personal data', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const offering = await createCourseOfferingFixture(prisma);
    const studentB = await createStudentFixture(prisma, {
      code: 'TST-0002',
      fullName: 'Benitez Maria Prueba',
      dni: '60000002',
      email: 'benitez@example.test',
    });
    const studentA = await createStudentFixture(prisma, {
      code: 'TST-0001',
      fullName: 'Acosta Juan Prueba',
      dni: '60000001',
      email: 'acosta@example.test',
    });

    await createEnrollmentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      studentId: studentB.studentId,
      status: 'DISABLED',
    });
    await createEnrollmentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      studentId: studentA.studentId,
      status: 'ACTIVE',
    });

    const res = await request(app)
      .get(`/course-offerings/${offering.courseOfferingId}/enrollments?page=1&pageSize=1`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const dto = enrollmentListResponseSchema.parse(res.body);
    expect(dto.offering.id).toBe(offering.courseOfferingId);
    expect(dto.total).toBe(2);
    expect(dto.items).toHaveLength(1);
    expect(dto.items[0]?.student.fullName).toBe('Acosta Juan Prueba');
    expect(dto.items[0]?.student).not.toHaveProperty('dni');
    expect(dto.items[0]?.student).not.toHaveProperty('email');
  }, 5_000);

  it('returns an empty list when offering has no enrollments', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const offering = await createCourseOfferingFixture(prisma);

    const res = await request(app)
      .get(`/course-offerings/${offering.courseOfferingId}/enrollments`)
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(200);
    const dto = enrollmentListResponseSchema.parse(res.body);
    expect(dto.total).toBe(0);
    expect(dto.items).toEqual([]);
  }, 5_000);

  it('returns 400 for invalid page, oversized pageSize, or unknown query fields', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const offering = await createCourseOfferingFixture(prisma);

    const badPage = await request(app)
      .get(`/course-offerings/${offering.courseOfferingId}/enrollments?page=0`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(badPage.status).toBe(400);

    const badPageSize = await request(app)
      .get(
        `/course-offerings/${offering.courseOfferingId}/enrollments?pageSize=${ENROLLMENT_LIST_PAGE_SIZE_MAX + 1}`,
      )
      .set('Authorization', `Bearer ${member.token}`);
    expect(badPageSize.status).toBe(400);

    const unknownQuery = await request(app)
      .get(`/course-offerings/${offering.courseOfferingId}/enrollments?extra=1`)
      .set('Authorization', `Bearer ${member.token}`);
    expect(unknownQuery.status).toBe(400);
  }, 5_000);

  it('returns 404 when offering does not exist', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const res = await request(app)
      .get('/course-offerings/off-missing/enrollments')
      .set('Authorization', `Bearer ${member.token}`);

    expect(res.status).toBe(404);
  }, 5_000);

  it('returns 403 when actor lacks academico.ver permission', async () => {
    const actorWithoutRoles = await createActor([]);
    const offering = await createCourseOfferingFixture(prisma);

    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'get',
      path: `/course-offerings/${offering.courseOfferingId}/enrollments`,
      authHeader: actorWithoutRoles.authHeader,
      actorId: actorWithoutRoles.user.id,
      expectedPermission: 'academico.ver',
    });
  }, 5_000);
});
