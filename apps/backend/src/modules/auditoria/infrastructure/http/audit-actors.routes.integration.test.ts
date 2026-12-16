import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { InMemoryFileStorage } from '../../../../shared/storage/in-memory-file-storage.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';

describe('GET /auditoria/actores (PostgreSQL real, HU-096, INC-1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-audit-actors-route',
  });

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
        emailSender: new InMemoryEmailSender(),
        fileStorage: new InMemoryFileStorage(),
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  it('returns users matching the search', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    const maria = await prisma.user.create({
      data: {
        names: 'María José',
        firstSurname: 'Pérez',
        secondSurname: 'Salazar',
        email: 'maria.perez@example.test',
        dni: '71234567',
      },
    });
    await prisma.user.create({
      data: {
        names: 'Jorge',
        firstSurname: 'Ramírez',
        secondSurname: null,
        email: 'jorge.ramirez@example.test',
      },
    });

    const res = await request(app)
      .get('/auditoria/actores?search=Mar%C3%ADa&limit=10')
      .set('Authorization', `Bearer ${admin.token}`);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({
      items: [{ id: maria.id, name: 'María José Pérez Salazar' }],
    });
  }, 5_000);

  it('rejects limit above 50', async () => {
    const admin = await createActor(['ADMINISTRATOR']);

    const res = await request(app)
      .get('/auditoria/actores?limit=51')
      .set('Authorization', `Bearer ${admin.token}`);

    expect(res.status).toBe(400);
  }, 5_000);

  it('rejects unknown query fields', async () => {
    const admin = await createActor(['ADMINISTRATOR']);

    const res = await request(app)
      .get('/auditoria/actores?extra=1')
      .set('Authorization', `Bearer ${admin.token}`);

    expect(res.status).toBe(400);
  }, 5_000);

  it('returns 403 without audit permission', async () => {
    const teacher = await createActor(['TEACHER']);

    const res = await request(app)
      .get('/auditoria/actores')
      .set('Authorization', `Bearer ${teacher.token}`);

    expect(res.status).toBe(403);
  }, 5_000);
});
