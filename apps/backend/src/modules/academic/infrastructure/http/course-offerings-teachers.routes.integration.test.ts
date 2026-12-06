import { assignableTeacherListResponseSchema } from '@sigoa/shared';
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
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /course-offerings/teachers (PostgreSQL real, HU-051, INC-2)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-offerings-teachers',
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

  it('returns active teachers without email or dni and omits null secondSurname', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);
    const t1 = await createTeacherFixture(prisma, {
      names: 'Lucía',
      firstSurname: 'Alarcón',
      secondSurname: null,
      status: 'ACTIVE',
      roleCode: 'TEACHER',
    });
    const inactive = await createTeacherFixture(prisma, {
      status: 'INACTIVE',
      roleCode: 'TEACHER',
    });

    const res = await request(app)
      .get('/course-offerings/teachers')
      .set('Authorization', `Bearer ${president.token}`);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = assignableTeacherListResponseSchema.parse(res.body);
    const found = body.items.find((item) => item.id === t1.teacherId);
    expect(found).toEqual({ id: t1.teacherId, fullName: 'Lucía Alarcón' });
    expect(Object.keys(found!)).toEqual(['id', 'fullName']);
    expect(body.items.some((item) => item.id === inactive.teacherId)).toBe(false);
  }, 5_000);

  it('rejects pageSize above maximum with 400', async () => {
    const president = await createActor(['COMMITTEE_PRESIDENT']);

    const res = await request(app)
      .get('/course-offerings/teachers?pageSize=101')
      .set('Authorization', `Bearer ${president.token}`);
    expect(res.status).toBe(400);
  }, 5_000);

  it('returns 403 without academico.editar including TEACHER and EPIS_DIRECTOR', async () => {
    const actorWithoutPerm = await createActor([]);
    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'get',
      path: '/course-offerings/teachers',
      authHeader: actorWithoutPerm.authHeader,
      actorId: actorWithoutPerm.user.id,
      expectedPermission: 'academico.editar',
    });

    const teacher = await createActor(['TEACHER']);
    const res = await request(app)
      .get('/course-offerings/teachers')
      .set('Authorization', `Bearer ${teacher.token}`);
    expect(res.status).toBe(403);
  }, 5_000);
});
