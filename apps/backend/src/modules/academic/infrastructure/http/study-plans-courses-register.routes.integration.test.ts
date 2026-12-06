import { courseSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('POST /study-plans/:id/courses (PostgreSQL real, HU-050, T-050-16)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-courses-register',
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

  it('registers the course and audits it', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-http-reg',
    });

    const res = await request(app)
      .post(`/study-plans/${studyPlanId}/courses`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({
        cycle: 1,
        code: 'SI-101',
        name: 'Algoritmos y Estructura de Datos',
        credits: 4,
      });

    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    const dto = courseSchema.parse(res.body);
    expect(dto.code).toBe('SI-101');

    const audit = await prisma.auditLog.findFirst({
      where: { entity: 'Course', entityId: dto.id },
    });
    expect(audit?.action).toBe('CREATE');
  }, 5_000);

  it('returns 409 for a repeated code', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { studyPlanId } = await createCourseFixture(prisma, {
      programId: 'prog-course-http-dup',
      code: 'SI-101',
    });

    const res = await request(app)
      .post(`/study-plans/${studyPlanId}/courses`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({
        cycle: 1,
        code: 'si-101',
        name: 'Duplicado',
        credits: 4,
      });

    expect(res.status).toBe(409);
  }, 5_000);

  it('normalizes the code', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-http-norm',
    });

    const res = await request(app)
      .post(`/study-plans/${studyPlanId}/courses`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({
        cycle: 2,
        code: '  si-201  ',
        name: 'Base de Datos',
        credits: 4,
      });

    expect(res.status).toBe(201);
    const dto = courseSchema.parse(res.body);
    expect(dto.code).toBe('SI-201');
  }, 5_000);

  it('returns 400 for unknown fields, cycle out of range, long code or name, and empty body', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-http-400',
    });

    const unknownRes = await request(app)
      .post(`/study-plans/${studyPlanId}/courses`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ cycle: 1, code: 'SI-101', name: 'Algoritmos', credits: 4, extra: true });
    expect(unknownRes.status).toBe(400);

    const cycleRes = await request(app)
      .post(`/study-plans/${studyPlanId}/courses`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ cycle: 13, code: 'SI-101', name: 'Algoritmos', credits: 4 });
    expect(cycleRes.status).toBe(400);

    const longCodeRes = await request(app)
      .post(`/study-plans/${studyPlanId}/courses`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ cycle: 1, code: 'A'.repeat(21), name: 'Algoritmos', credits: 4 });
    expect(longCodeRes.status).toBe(400);

    const longNameRes = await request(app)
      .post(`/study-plans/${studyPlanId}/courses`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({ cycle: 1, code: 'SI-101', name: 'N'.repeat(201), credits: 4 });
    expect(longNameRes.status).toBe(400);

    const emptyRes = await request(app)
      .post(`/study-plans/${studyPlanId}/courses`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({});
    expect(emptyRes.status).toBe(400);
  }, 5_000);

  it('accepts the minimum valid course', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-http-min',
    });

    const res = await request(app)
      .post(`/study-plans/${studyPlanId}/courses`)
      .set('Authorization', `Bearer ${member.token}`)
      .send({
        cycle: 1,
        code: 'A',
        name: 'X',
        credits: 1,
      });

    expect(res.status).toBe(201);
    const dto = courseSchema.parse(res.body);
    expect(dto.code).toBe('A');
    expect(dto.name).toBe('X');
  }, 5_000);

  it('returns 403 without academico.editar', async () => {
    const unauthorized = await createActor([]);

    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'post',
      path: '/study-plans/sp-1/courses',
      authHeader: `Bearer ${unauthorized.token}`,
      actorId: unauthorized.user.id,
      expectedPermission: 'academico.editar',
      body: { cycle: 1, code: 'SI-101', name: 'Algoritmos', credits: 4 },
    });
  }, 5_000);

  it('returns 404 for an unknown plan', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const res = await request(app)
      .post('/study-plans/unknown-plan/courses')
      .set('Authorization', `Bearer ${member.token}`)
      .send({
        cycle: 1,
        code: 'SI-101',
        name: 'Algoritmos',
        credits: 4,
      });

    expect(res.status).toBe(404);
  }, 5_000);
});
