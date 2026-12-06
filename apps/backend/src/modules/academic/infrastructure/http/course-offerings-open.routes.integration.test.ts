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
import { createTeacherFixture } from '../../../../test/factories/course-offerings.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { createSemesterFixture } from '../../../../test/factories/semesters.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('POST /course-offerings (PostgreSQL real, HU-051, T-051-18)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-offerings-open',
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

  it('creates an offering with and without teacher using default group A', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-co-http-open',
    });
    const { courseId } = await createCourseFixture(prisma, {
      studyPlanId,
      code: 'SI-301',
      name: 'Gobierno de TI',
    });
    const { semesterId } = await createSemesterFixture(prisma, { code: '2026-II' });
    const teacher = await createTeacherFixture(prisma, {
      names: 'Ana',
      firstSurname: 'Torres',
      secondSurname: null,
    });

    const withoutTeacher = await request(app)
      .post('/course-offerings')
      .set('Authorization', `Bearer ${president.token}`)
      .send({ courseId, semesterId });

    expect(withoutTeacher.status).toBe(201);
    expect(withoutTeacher.headers['cache-control']).toBe('no-store');
    const dto1 = courseOfferingSchema.parse(withoutTeacher.body);
    expect(dto1.group).toBe('A');
    expect(dto1.teacher).toBeNull();

    const withTeacher = await request(app)
      .post('/course-offerings')
      .set('Authorization', `Bearer ${president.token}`)
      .send({ courseId, semesterId, group: 'b1', teacherId: teacher.teacherId });

    expect(withTeacher.status).toBe(201);
    const dto2 = courseOfferingSchema.parse(withTeacher.body);
    expect(dto2.group).toBe('B1');
    expect(dto2.teacher).toEqual({ id: teacher.teacherId, fullName: 'Ana Torres' });

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'CourseOffering', entityId: dto2.id },
    });
    expect(audit?.action).toBe('CREATE');
  }, 5_000);

  it('rejects out-of-bounds and unknown fields with 400', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const tooLongGroup = await request(app)
      .post('/course-offerings')
      .set('Authorization', `Bearer ${president.token}`)
      .send({ courseId: 'c-1', semesterId: 's-1', group: 'GRUPO123456' });
    expect(tooLongGroup.status).toBe(400);

    const tooLongId = await request(app)
      .post('/course-offerings')
      .set('Authorization', `Bearer ${president.token}`)
      .send({ courseId: 'a'.repeat(65), semesterId: 's-1' });
    expect(tooLongId.status).toBe(400);

    const unknownField = await request(app)
      .post('/course-offerings')
      .set('Authorization', `Bearer ${president.token}`)
      .send({ courseId: 'c-1', semesterId: 's-1', extra: true });
    expect(unknownField.status).toBe(400);
  }, 5_000);

  it('returns 403 when lacking academico.editar including TEACHER with own scope', async () => {
    const actorWithoutPerm = await createActor([]);
    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'post',
      path: '/course-offerings',
      authHeader: actorWithoutPerm.authHeader,
      actorId: actorWithoutPerm.user.id,
      expectedPermission: 'academico.editar',
      body: { courseId: 'c-1', semesterId: 's-1' },
    });

    const teacher = await createActor(['TEACHER']);
    const res = await request(app)
      .post('/course-offerings')
      .set('Authorization', `Bearer ${teacher.token}`)
      .send({ courseId: 'c-1', semesterId: 's-1' });
    expect(res.status).toBe(403);
  }, 5_000);

  it('returns 404 when course or semester does not exist', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { courseId } = await createCourseFixture(prisma);
    const { semesterId } = await createSemesterFixture(prisma);

    const missingCourse = await request(app)
      .post('/course-offerings')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ courseId: 'missing-course', semesterId });
    expect(missingCourse.status).toBe(404);

    const missingSemester = await request(app)
      .post('/course-offerings')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ courseId, semesterId: 'missing-semester' });
    expect(missingSemester.status).toBe(404);
  }, 5_000);

  it('returns 409 when offering already exists and 422 when teacher is not assignable', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { courseId } = await createCourseFixture(prisma);
    const { semesterId } = await createSemesterFixture(prisma);
    const nonTeacher = await createTeacherFixture(prisma, {
      status: 'ACTIVE',
      roleCode: 'ADMINISTRATOR',
    });

    const invalidTeacher = await request(app)
      .post('/course-offerings')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ courseId, semesterId, teacherId: nonTeacher.teacherId });
    expect(invalidTeacher.status).toBe(422);

    const first = await request(app)
      .post('/course-offerings')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ courseId, semesterId, group: 'A' });
    expect(first.status).toBe(201);

    const duplicate = await request(app)
      .post('/course-offerings')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ courseId, semesterId, group: 'a' });
    expect(duplicate.status).toBe(409);
  }, 5_000);
});
