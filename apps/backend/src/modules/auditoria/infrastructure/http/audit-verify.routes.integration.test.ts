import { auditVerificationSchema } from '@sigoa/shared';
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

describe('POST /auditoria/verificar (PostgreSQL real, HU-071, T-071-15)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-audit-verify',
  });
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(unitOfWork);

  let scans = 0;
  let received = 0;
  let gate: Promise<void> = Promise.resolve();

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      instance.use('/auditoria/verificar', (_req, _res, next) => {
        received += 1;
        next();
      });
      setupAppRoutes(instance, {
        env,
        unitOfWork,
        auditLogger: auditServices.auditLogger,
        dbProvider: unitOfWork,
        emailSender: new InMemoryEmailSender(),
        auditChainVerifier: {
          async verify(batchSize) {
            scans += 1;
            await gate;
            return auditServices.chainVerifier.verify(batchSize);
          },
        },
      });
    },
  });

  beforeEach(async () => {
    scans = 0;
    received = 0;
    gate = Promise.resolve();
    await seedAuthorizationFast(prisma);
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const verify = (token: string, body?: Record<string, unknown>) => {
    const req = request(app).post('/auditoria/verificar').set('Authorization', `Bearer ${token}`);
    return body ? req.send(body) : req;
  };

  async function seedChain(count: number): Promise<void> {
    await unitOfWork.run(async () => {
      for (let index = 1; index <= count; index += 1) {
        await auditServices.auditLogger.log({
          action: index === 1 ? 'CREATE' : 'UPDATE',
          entity: 'Parameter',
          entityId: `param-${index}`,
          actor: `user-${index}`,
          before: index === 1 ? null : { value: index - 1 },
          after: { value: index },
        });
      }
    });
  }

  it('reports an intact chain', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    await seedChain(5);

    const response = await verify(admin.token);

    expect(response.status).toBe(200);
    expect(auditVerificationSchema.parse(response.body)).toMatchObject({
      valid: true,
      checked: 5,
      firstInvalid: null,
    });
    expect(response.headers['cache-control']).toBe('no-store');
  }, 5_000);

  it('reports an intact empty chain', async () => {
    const admin = await createActor(['COMMITTEE_PRESIDENT']);

    const response = await verify(admin.token);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ valid: true, checked: 0, firstInvalid: null });
  }, 5_000);

  it('does not append anything to the audit log', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    await seedChain(3);

    await verify(admin.token);

    expect(await prisma.auditLog.count()).toBe(3);
  }, 5_000);

  it('reports the first altered record after a direct database change', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    await seedChain(6);
    // El cliente de la prueba es el propietario de la base (no el rol de la aplicación): puede
    // alterar lo que la aplicación no podría, que es justo lo que la verificación debe detectar.
    await prisma.$executeRaw`UPDATE audit_logs SET "after" = '{"value": 999}'::jsonb WHERE sequence = 3`;
    await prisma.$executeRaw`UPDATE audit_logs SET "after" = '{"value": 888}'::jsonb WHERE sequence = 5`;

    const response = await verify(admin.token);

    expect(response.status).toBe(200);
    expect(auditVerificationSchema.parse(response.body)).toMatchObject({
      valid: false,
      checked: 2,
      firstInvalid: { sequence: '3', reason: 'HASH_MISMATCH' },
    });
  }, 5_000);

  it('reports a sequence gap when an intermediate record is deleted', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    await seedChain(5);
    await prisma.$executeRaw`DELETE FROM audit_logs WHERE sequence = 3`;

    const response = await verify(admin.token);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      valid: false,
      checked: 2,
      firstInvalid: { sequence: '4', reason: 'SEQUENCE_GAP' },
    });
  }, 5_000);

  it('reports a head mismatch when the tail of the chain is deleted', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    await seedChain(4);
    await prisma.$executeRaw`DELETE FROM audit_logs WHERE sequence = 4`;

    const response = await verify(admin.token);

    expect(response.body).toMatchObject({
      valid: false,
      checked: 3,
      firstInvalid: { reason: 'HEAD_MISMATCH' },
    });
  }, 5_000);

  it('verifies a longer chain within the time budget', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    await seedChain(500);

    const response = await verify(admin.token);

    expect(response.body).toMatchObject({ valid: true, checked: 500 });
  }, 5_000);

  it('serves concurrent verification requests with one scan', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    await seedChain(5);

    for (let round = 0; round < 3; round += 1) {
      scans = 0;
      received = 0;
      let release!: () => void;
      gate = new Promise<void>((resolve) => {
        release = resolve;
      });

      const pending = Array.from({ length: 5 }, () => verify(admin.token).then((res) => res));
      // La verificación espera la compuerta hasta que las cinco peticiones llegaron al servidor.
      await expect
        .poll(() => received === 5 && scans >= 1, { timeout: 4_000, interval: 5 })
        .toBe(true);
      release();
      const responses = await Promise.all(pending);

      expect(responses.map((response) => response.status)).toEqual([200, 200, 200, 200, 200]);
      for (const response of responses) {
        expect(auditVerificationSchema.parse(response.body)).toMatchObject({
          valid: true,
          checked: 5,
          firstInvalid: null,
        });
      }
      // Las peticiones comparten el vuelo en VerifyAuditIntegrityUseCase (`scans < 5`). Si alguna
      // termina authenticate/requirePermission después de `release()`, puede iniciar otro scan
      // con un `verifiedAt` distinto, por lo que hay a lo sumo tantos resultados como `scans`.
      expect(scans).toBeLessThan(5);
      expect(
        new Set(responses.map((response) => JSON.stringify(response.body))).size,
      ).toBeLessThanOrEqual(scans);
    }
  }, 5_000);

  it('forbids an actor without auditoria.ver and records the denial', async () => {
    const teacher = await createActor(['TEACHER']);

    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'post',
      path: '/auditoria/verificar',
      authHeader: teacher.authHeader,
      actorId: teacher.user.id,
      expectedPermission: 'auditoria.ver',
    });
    expect(scans).toBe(0);
  }, 5_000);

  it('rejects an unauthenticated request with 401', async () => {
    const response = await request(app).post('/auditoria/verificar');

    expect(response.status).toBe(401);
  }, 5_000);

  it('rejects a body with unknown fields with 400', async () => {
    const admin = await createActor(['ADMINISTRATOR']);

    const response = await verify(admin.token, { force: true });

    expect(response.status).toBe(400);
    expect(scans).toBe(0);
    expect(JSON.stringify(response.body)).not.toMatch(/stack|prisma|node_modules/i);
  }, 5_000);
});
