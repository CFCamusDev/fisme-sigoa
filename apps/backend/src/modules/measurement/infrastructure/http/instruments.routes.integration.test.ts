import { instrumentDtoSchema } from '@sigoa/shared';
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
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('POST /instruments (PostgreSQL real, HU-055, T-055-28)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-instruments-http',
  });

  const emailSender = new InMemoryEmailSender();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        env,
        dbProvider: uow,
        unitOfWork: uow,
        auditLogger: auditServices.auditLogger,
        emailSender,
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('creates a rubric as the assigned teacher and returns 201 with the dto', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', teacher.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        title: 'Rúbrica de Tesis II',
      });

    expect(response.status).toBe(201);
    expect(response.headers['cache-control']).toBe('no-store');
    const parsed = instrumentDtoSchema.parse(response.body.instrument);
    expect(parsed).toMatchObject({
      courseOfferingId: offering.courseOfferingId,
      type: 'RUBRIC',
      title: 'Rúbrica de Tesis II',
      version: 1,
      status: 'DRAFT',
      maxScore: 0,
      criteria: [],
    });
  });

  it('lets the president create for any assigned course', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', president.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'CHECKLIST',
        title: 'Lista creada por presidente',
      });

    expect(response.status).toBe(201);
    expect(response.body.instrument.title).toBe('Lista creada por presidente');
  });

  it("returns 403 for another teacher's course", async () => {
    const owner = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const other = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: owner.user.id });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', other.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        title: 'Intento ajeno',
      });

    expect(response.status).toBe(403);
  });

  it('returns 403 for a role that only views', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const committeeMember = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_MEMBER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', committeeMember.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        title: 'Sin permiso de edición',
      });

    expect(response.status).toBe(403);
  });

  it('returns 401 without authentication', async () => {
    const response = await request(app).post('/instruments').send({
      courseOfferingId: 'co-1',
      type: 'RUBRIC',
      title: 'Sin sesión',
    });

    expect(response.status).toBe(401);
  });

  it('returns 400 for a missing title', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', teacher.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
      });

    expect(response.status).toBe(400);
  });

  it('returns 400 for an over-long title', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', teacher.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        title: 'A'.repeat(121),
      });

    expect(response.status).toBe(400);
  });

  it('returns 400 for an unknown type', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', teacher.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'EXAM',
        title: 'Tipo inválido',
      });

    expect(response.status).toBe(400);
  });

  it('returns 400 for unknown fields such as maxScore', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', teacher.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        title: 'Con puntaje manual',
        maxScore: 20,
      });

    expect(response.status).toBe(400);
  });

  it('trims the title and accepts the minimum body', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', teacher.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'OBSERVATION_GUIDE',
        title: '  G  ',
      });

    expect(response.status).toBe(201);
    expect(response.body.instrument.title).toBe('G');
  });

  it('returns 404 for an unknown course to a global holder', async () => {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', president.authHeader)
      .send({
        courseOfferingId: 'unknown-offering-id',
        type: 'RUBRIC',
        title: 'Curso inexistente',
      });

    expect(response.status).toBe(404);
  });

  it('returns 409 for a course without teacher', async () => {
    const president = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_PRESIDENT'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: null });

    const response = await request(app)
      .post('/instruments')
      .set('Authorization', president.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        title: 'Curso sin docente',
      });

    expect(response.status).toBe(409);
  });

  it('returns 409 for a repeated title', async () => {
    const teacher = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['TEACHER'],
    });
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.user.id });

    const first = await request(app)
      .post('/instruments')
      .set('Authorization', teacher.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        title: 'Rúbrica repetida',
      });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post('/instruments')
      .set('Authorization', teacher.authHeader)
      .send({
        courseOfferingId: offering.courseOfferingId,
        type: 'RUBRIC',
        title: 'Rúbrica repetida',
      });
    expect(second.status).toBe(409);
  });
});
