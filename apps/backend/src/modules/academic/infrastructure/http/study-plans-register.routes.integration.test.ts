import { studyPlanSchema } from '@sigoa/shared';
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
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('POST /study-plans (PostgreSQL real, HU-049, T-049-18)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-study-plans-register',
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

  it('registers the plan as current and returns 201', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    await prisma.program.create({
      data: {
        id: 'prog-reg-1',
        code: 'EPIS-REG-1',
        name: 'Programa de prueba',
        faculty: 'FISME',
      },
    });

    const res = await request(app)
      .post('/study-plans')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ curriculumNumber: 4, version: 1, makeCurrent: true });

    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toBe('no-store');
    const dto = studyPlanSchema.parse(res.body);
    expect(dto.curriculumNumber).toBe(4);
    expect(dto.version).toBe(1);
    expect(dto.status).toBe('CURRENT');
  }, 5_000);

  it('demotes the previous current plan when makeCurrent is true', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const previous = await createStudyPlanFixture(prisma, {
      programId: 'prog-reg-demote',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });

    const res = await request(app)
      .post('/study-plans')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ curriculumNumber: 5, version: 1, makeCurrent: true });

    expect(res.status).toBe(201);
    const dto = studyPlanSchema.parse(res.body);
    expect(dto.status).toBe('CURRENT');

    const prevRow = await prisma.studyPlan.findUniqueOrThrow({
      where: { id: previous.studyPlanId },
    });
    expect(prevRow.status).toBe('HISTORICAL');
  }, 5_000);

  it('creates a historical plan when makeCurrent is false', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const previous = await createStudyPlanFixture(prisma, {
      programId: 'prog-reg-hist',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });

    const res = await request(app)
      .post('/study-plans')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ curriculumNumber: 5, version: 1, makeCurrent: false });

    expect(res.status).toBe(201);
    const dto = studyPlanSchema.parse(res.body);
    expect(dto.status).toBe('HISTORICAL');

    const prevRow = await prisma.studyPlan.findUniqueOrThrow({
      where: { id: previous.studyPlanId },
    });
    expect(prevRow.status).toBe('CURRENT');
  }, 5_000);

  it('accepts a body without makeCurrent', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    await prisma.program.create({
      data: {
        id: 'prog-reg-default',
        code: 'EPIS-REG-DEF',
        name: 'Programa de prueba',
        faculty: 'FISME',
      },
    });

    const res = await request(app)
      .post('/study-plans')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ curriculumNumber: 4, version: 2 });

    expect(res.status).toBe(201);
    const dto = studyPlanSchema.parse(res.body);
    expect(dto.status).toBe('CURRENT');
  }, 5_000);

  it('returns 400 for an empty body', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const res = await request(app)
      .post('/study-plans')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({});

    expect(res.status).toBe(400);
  }, 5_000);

  it('returns 400 for a number or version out of range, non-integer or unknown field', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const outOfRangeRes = await request(app)
      .post('/study-plans')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ curriculumNumber: 1000, version: 1 });
    expect(outOfRangeRes.status).toBe(400);

    const nonIntegerRes = await request(app)
      .post('/study-plans')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ curriculumNumber: 4, version: 1.5 });
    expect(nonIntegerRes.status).toBe(400);

    const unknownFieldRes = await request(app)
      .post('/study-plans')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ curriculumNumber: 4, version: 1, extra: 'unexpected' });
    expect(unknownFieldRes.status).toBe(400);
  }, 5_000);

  it('returns 409 for a duplicated number and version', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    await createStudyPlanFixture(prisma, {
      programId: 'prog-reg-dup',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });

    const res = await request(app)
      .post('/study-plans')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ curriculumNumber: 4, version: 1, makeCurrent: false });

    expect(res.status).toBe(409);
  }, 5_000);

  it('returns 401 without token', async () => {
    const res = await request(app).post('/study-plans').send({ curriculumNumber: 4, version: 1 });

    expect(res.status).toBe(401);
  }, 5_000);

  it('returns 403 and records ACCESS_DENIED without academico.editar', async () => {
    const director = await createActor(['PROGRAM_DIRECTOR']);

    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'post',
      path: '/study-plans',
      authHeader: `Bearer ${director.accessToken}`,
      actorId: director.user.id,
      expectedPermission: 'academico.editar',
      body: { curriculumNumber: 4, version: 1 },
    });
  }, 5_000);
});
