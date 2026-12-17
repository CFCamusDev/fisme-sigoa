import { auditLogPageSchema } from '@sigoa/shared';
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

function todayInLima(offsetDays = 0): string {
  const base = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(base);
}

describe('GET /auditoria (PostgreSQL real, HU-071, T-071-14)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-audit-routes',
  });
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(unitOfWork);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        env,
        unitOfWork,
        auditLogger: auditServices.auditLogger,
        dbProvider: unitOfWork,
        emailSender: new InMemoryEmailSender(),
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const getAudit = (token: string, query: Record<string, string> = {}) =>
    request(app).get('/auditoria').query(query).set('Authorization', `Bearer ${token}`);

  /** Registra eventos ficticios en la cadena real, en una sola transacción. */
  async function seedEvents(): Promise<void> {
    await unitOfWork.run(async () => {
      await auditServices.auditLogger.log({
        action: 'CREATE',
        entity: 'Parameter',
        entityId: 'param-1',
        actor: 'user-a',
        ip: '203.0.113.10',
        after: { value: 1 },
      });
      await auditServices.auditLogger.log({
        action: 'UPDATE',
        entity: 'Parameter',
        entityId: 'param-1',
        actor: 'user-a',
        ip: '203.0.113.10',
        before: { value: 1 },
        after: { value: 2 },
      });
      await auditServices.auditLogger.log({
        action: 'STATE_CHANGE',
        entity: 'Session',
        entityId: 'session-1',
        actor: 'user-b',
        before: { status: 'DRAFT' },
        after: { status: 'IN_REVIEW' },
      });
      await auditServices.auditLogger.log({
        action: 'LOGIN_SUCCESS',
        entity: 'User',
        entityId: 'user-b',
        actor: 'user-b',
      });
    });
  }

  it('filters the audit log and returns before and after', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    await seedEvents();

    const response = await getAudit(admin.token, {
      actor: 'user-a',
      entity: 'Parameter',
      action: 'UPDATE',
      from: todayInLima(-1),
      to: todayInLima(1),
    });

    expect(response.status).toBe(200);
    const body = auditLogPageSchema.parse(response.body);
    expect(body.total).toBe(1);
    expect(body.items[0]).toMatchObject({
      actor: 'user-a',
      entity: 'Parameter',
      action: 'UPDATE',
      before: { value: 1 },
      after: { value: 2 },
      ip: '203.0.113.10',
    });
    expect(response.headers['cache-control']).toBe('no-store');
  }, 5_000);

  it('returns the records newest first and paginates them', async () => {
    const admin = await createActor(['COMMITTEE_PRESIDENT']);
    await seedEvents();

    const first = auditLogPageSchema.parse((await getAudit(admin.token, { pageSize: '3' })).body);
    const second = auditLogPageSchema.parse(
      (await getAudit(admin.token, { pageSize: '3', page: '2' })).body,
    );

    expect(first.total).toBe(4);
    expect(first.items.map((item) => item.sequence)).toEqual(['4', '3', '2']);
    expect(second.items.map((item) => item.sequence)).toEqual(['1']);
    expect(first.items[0]!.previousHash).toBe(first.items[1]!.hash);
  }, 5_000);

  it('finds a record by its exact sequence', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    await seedEvents();

    const body = auditLogPageSchema.parse((await getAudit(admin.token, { sequence: '3' })).body);

    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({
      sequence: '3',
      entity: 'Session',
      action: 'STATE_CHANGE',
    });
  }, 5_000);

  it('excludes records outside the requested dates', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    await seedEvents();

    const body = auditLogPageSchema.parse(
      (await getAudit(admin.token, { to: todayInLima(-1) })).body,
    );

    expect(body.total).toBe(0);
    expect(body.items).toEqual([]);
  }, 5_000);

  it('returns an empty page when the audit log has no records', async () => {
    const admin = await createActor(['ADMINISTRATOR']);

    const response = await getAudit(admin.token);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ items: [], page: 1, pageSize: 20, total: 0 });
  }, 5_000);

  it('forbids an actor without auditoria.ver and records the denial', async () => {
    const teacher = await createActor(['TEACHER']);

    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'get',
      path: '/auditoria',
      authHeader: teacher.authHeader,
      actorId: teacher.user.id,
      expectedPermission: 'auditoria.ver',
    });
  }, 5_000);

  it('rejects an unauthenticated request with 401', async () => {
    const response = await request(app).get('/auditoria');

    expect(response.status).toBe(401);
  }, 5_000);

  it.each([
    ['pageSize 0', { pageSize: '0' }],
    ['pageSize 101', { pageSize: '101' }],
    ['pageSize 1000000', { pageSize: '1000000' }],
    ['page 0', { page: '0' }],
    ['actor too long', { actor: 'a'.repeat(129) }],
    ['entity too long', { entity: 'e'.repeat(101) }],
    ['unknown action', { action: 'DROP' }],
    ['nonexistent date', { from: '2026-02-31' }],
    ['negative sequence', { sequence: '-1' }],
    ['unknown field', { password: 'x' }],
  ])(
    'rejects %s with 400',
    async (_name, query) => {
      const admin = await createActor(['ADMINISTRATOR']);

      const response = await getAudit(admin.token, query);

      expect(response.status).toBe(400);
      expect(JSON.stringify(response.body)).not.toMatch(/stack|prisma|node_modules/i);
    },
    5_000,
  );

  it('rejects an inverted date range with 400', async () => {
    const admin = await createActor(['ADMINISTRATOR']);

    const response = await getAudit(admin.token, { from: '2026-12-11', to: '2026-12-10' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  }, 5_000);

  it('resolves actor names and entity labels in one page', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    const actorUser = await prisma.user.create({
      data: {
        names: 'Lucía',
        firstSurname: 'Torres',
        secondSurname: null,
        email: 'lucia.audit@example.test',
      },
    });
    const resolution = await prisma.resolution.create({
      data: {
        type: 'IMPROVEMENT_PLAN',
        number: 'RD-PM-55/2027',
        issuedOn: new Date('2027-04-01T00:00:00.000Z'),
        status: 'REGISTERED',
        createdBy: 'seed',
      },
    });
    await unitOfWork.run(async () => {
      await auditServices.auditLogger.log({
        action: 'CREATE',
        entity: 'Resolution',
        entityId: resolution.id,
        actor: actorUser.id,
        after: { number: 'RD-PM-55/2027' },
      });
    });

    const res = await getAudit(admin.token, { entity: 'Resolution' });
    expect(res.status).toBe(200);
    const body = auditLogPageSchema.parse(res.body);
    expect(body.items[0]?.actorName).toBe('Lucía Torres');
    expect(body.items[0]?.entityLabel).toBe('RD-PM-55/2027');
  }, 5_000);

  it('returns nulls for unresolved entities', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    await unitOfWork.run(async () => {
      await auditServices.auditLogger.log({
        action: 'UPDATE',
        entity: 'UnknownEntity',
        entityId: 'missing-id',
        actor: 'system',
        before: { x: 1 },
        after: { x: 2 },
      });
    });

    const res = await getAudit(admin.token, { entity: 'UnknownEntity' });
    expect(res.status).toBe(200);
    const body = auditLogPageSchema.parse(res.body);
    expect(body.items[0]?.actorName).toBe('Sistema');
    expect(body.items[0]?.entityLabel).toBeNull();
  }, 5_000);
});
