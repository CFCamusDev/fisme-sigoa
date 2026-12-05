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

describe('POST /study-plans/:id/current (PostgreSQL real, HU-049, T-049-19)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-study-plans-current',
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

  it('promotes a plan and demotes the previous one', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const previous = await createStudyPlanFixture(prisma, {
      programId: 'prog-cur-1',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });
    const target = await createStudyPlanFixture(prisma, {
      programId: previous.programId,
      createProgram: false,
      curriculumNumber: 5,
      version: 1,
      status: 'HISTORICAL',
    });

    const res = await request(app)
      .post(`/study-plans/${target.studyPlanId}/current`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send();

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const dto = studyPlanSchema.parse(res.body);
    expect(dto.id).toBe(target.studyPlanId);
    expect(dto.status).toBe('CURRENT');

    const prevRow = await prisma.studyPlan.findUniqueOrThrow({
      where: { id: previous.studyPlanId },
    });
    expect(prevRow.status).toBe('HISTORICAL');
  }, 5_000);

  it('is idempotent when the plan is already current', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const current = await createStudyPlanFixture(prisma, {
      programId: 'prog-cur-idem',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });

    const auditCountBefore = await prisma.auditLog.count({
      where: { entity: 'StudyPlan', entityId: current.studyPlanId },
    });

    const res = await request(app)
      .post(`/study-plans/${current.studyPlanId}/current`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({});

    expect(res.status).toBe(200);
    const dto = studyPlanSchema.parse(res.body);
    expect(dto.status).toBe('CURRENT');

    const auditCountAfter = await prisma.auditLog.count({
      where: { entity: 'StudyPlan', entityId: current.studyPlanId },
    });
    expect(auditCountAfter).toBe(auditCountBefore);
  }, 5_000);

  it('returns 404 for an unknown plan', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    await prisma.program.create({
      data: {
        id: 'prog-cur-404',
        code: 'EPIS-CUR-404',
        name: 'Programa de prueba',
        faculty: 'FISME',
      },
    });

    const res = await request(app)
      .post('/study-plans/missing-plan-id/current')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({});

    expect(res.status).toBe(404);
  }, 5_000);

  it('returns 400 for an id longer than 64 characters or a body with unknown fields', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const longIdRes = await request(app)
      .post(`/study-plans/${'x'.repeat(65)}/current`)
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({});
    expect(longIdRes.status).toBe(400);

    const unknownBodyRes = await request(app)
      .post('/study-plans/sp-1/current')
      .set('Authorization', `Bearer ${member.accessToken}`)
      .send({ extra: 'unexpected' });
    expect(unknownBodyRes.status).toBe(400);
  }, 5_000);

  it('returns 403 and records ACCESS_DENIED without academico.editar', async () => {
    const director = await createActor(['PROGRAM_DIRECTOR']);

    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'post',
      path: '/study-plans/sp-1/current',
      authHeader: `Bearer ${director.accessToken}`,
      actorId: director.user.id,
      expectedPermission: 'academico.editar',
      body: {},
    });
  }, 5_000);

  it('is idempotent under repeated concurrent requests', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);
    const previous = await createStudyPlanFixture(prisma, {
      programId: 'prog-cur-conc',
      curriculumNumber: 4,
      version: 1,
      status: 'CURRENT',
    });

    for (let round = 0; round < 3; round += 1) {
      const target = await createStudyPlanFixture(prisma, {
        programId: previous.programId,
        createProgram: false,
        curriculumNumber: 5 + round,
        version: 1,
        status: 'HISTORICAL',
      });

      const responses = await Promise.all(
        Array.from({ length: 5 }, () =>
          request(app)
            .post(`/study-plans/${target.studyPlanId}/current`)
            .set('Authorization', `Bearer ${member.accessToken}`)
            .send({}),
        ),
      );

      for (const res of responses) {
        expect(res.status).toBe(200);
        const dto = studyPlanSchema.parse(res.body);
        expect(dto.id).toBe(target.studyPlanId);
        expect(dto.status).toBe('CURRENT');
      }

      const currentCount = await prisma.studyPlan.count({
        where: { programId: previous.programId, status: 'CURRENT' },
      });
      expect(currentCount).toBe(1);

      const promotionAudits = await prisma.auditLog.count({
        where: {
          entity: 'StudyPlan',
          entityId: target.studyPlanId,
          action: 'STATE_CHANGE',
        },
      });
      expect(promotionAudits).toBe(1);
    }
  }, 5_000);
});
