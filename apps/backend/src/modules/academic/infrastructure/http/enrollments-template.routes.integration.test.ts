import { ENROLLMENT_IMPORT_XLSX_MIME } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /course-offerings/enrollments/excel-template (PostgreSQL real, HU-052, INC-3)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-enrollments-template',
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

  it('downloads the enrollment excel template with expected headers and filename', async () => {
    const member = await createActor(['COMMITTEE_MEMBER']);

    const res = await request(app)
      .get('/course-offerings/enrollments/excel-template')
      .set('Authorization', `Bearer ${member.token}`)
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks)));
      });

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['content-type']).toContain(ENROLLMENT_IMPORT_XLSX_MIME);
    expect(res.headers['content-disposition']).toContain('plantilla-matricula.xlsx');
    expect(Buffer.isBuffer(res.body)).toBe(true);
    expect((res.body as Buffer).subarray(0, 4)).toEqual(Buffer.from('PK\x03\x04'));
  }, 5_000);

  it('returns 403 when actor lacks academico.importar permission', async () => {
    const teacher = await createActor(['TEACHER']);

    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'get',
      path: '/course-offerings/enrollments/excel-template',
      authHeader: teacher.authHeader,
      actorId: teacher.user.id,
      expectedPermission: 'academico.importar',
    });
  }, 5_000);
});
