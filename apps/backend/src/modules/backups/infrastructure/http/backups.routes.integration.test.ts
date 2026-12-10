import { backupSchema } from '@sigoa/shared';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createRoleWithGrants,
  seedAuthorizationFast,
} from '../../../../test/factories/authorization.js';
import { createBackupRecordFixture } from '../../../../test/factories/backups.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';
import { BackupRunFailedError } from '../../domain/errors/backup-errors.js';
import type { BackupFileStore } from '../../domain/ports/backup-file-store.js';
import type { BackupRunner } from '../../domain/ports/backup-runner.js';
import { InProcessBackupJobScheduler } from '../in-process-backup-job-scheduler.js';

/** Runner en memoria cuyo volcado queda retenido hasta `release()` (nunca `delay(N)`). */
class GatedRunner implements BackupRunner {
  calls: string[] = [];

  private gate: Promise<void> = Promise.resolve();

  private releaseGate: () => void = () => undefined;

  failWith: 'DUMP_FAILED' | 'TIMEOUT' | null = null;

  hold(): void {
    this.gate = new Promise<void>((resolve) => {
      this.releaseGate = resolve;
    });
  }

  release(): void {
    this.releaseGate();
  }

  async run(input: { fileName: string }): Promise<{ sizeBytes: number; sha256: string }> {
    this.calls.push(input.fileName);
    await this.gate;
    if (this.failWith) {
      throw new BackupRunFailedError(this.failWith);
    }
    return { sizeBytes: 2048, sha256: 'b'.repeat(64) };
  }
}

const emptyFileStore: BackupFileStore = {
  exists: async () => true,
  open: async () => null,
  listAutomatic: async () => [],
  computeSha256: async () => 'c'.repeat(64),
};

describe('POST /backups (PostgreSQL real, HU-072, T-072-19)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-backups-routes',
  });
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(unitOfWork);
  const runner = new GatedRunner();
  const scheduler = new InProcessBackupJobScheduler();

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        env,
        unitOfWork,
        auditLogger: auditServices.auditLogger,
        dbProvider: unitOfWork,
        emailSender: new InMemoryEmailSender(),
        backupRunner: runner,
        backupFileStore: emptyFileStore,
        backupJobScheduler: scheduler,
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
    runner.calls = [];
    runner.failWith = null;
    runner.hold();
    runner.release();
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const postBackup = (token: string) =>
    request(app).post('/backups').set('Authorization', `Bearer ${token}`).send({});

  it('answers 202 with the in-progress record and completes it after the job', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    runner.hold();

    const response = await postBackup(admin.token);

    expect(response.status).toBe(202);
    expect(response.headers['cache-control']).toBe('no-store');
    const body = backupSchema.parse(response.body);
    expect(body).toMatchObject({
      type: 'MANUAL',
      status: 'IN_PROGRESS',
      sizeBytes: null,
      sha256: null,
      completedAt: null,
      failureReason: null,
    });
    expect(body.fileName).toMatch(/\.sql\.gz$/);
    expect(body.requestedByName).not.toBeNull();

    runner.release();
    await scheduler.drain();

    const stored = await prisma.backupRecord.findUniqueOrThrow({ where: { id: body.id } });
    expect(stored.status).toBe('COMPLETED');
    expect(stored.sizeBytes).toBe(2048n);
    expect(stored.sha256).toBe('b'.repeat(64));
    expect(runner.calls).toEqual([body.fileName]);
  }, 5000);

  it('stores a closed failure reason when the dump fails', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    runner.failWith = 'TIMEOUT';

    const response = await postBackup(admin.token);
    await scheduler.drain();

    expect(response.status).toBe(202);
    const stored = await prisma.backupRecord.findUniqueOrThrow({
      where: { id: backupSchema.parse(response.body).id },
    });
    expect(stored).toMatchObject({ status: 'FAILED', failureReason: 'TIMEOUT' });
  }, 5000);

  it('audits the creation and the completion', async () => {
    const admin = await createActor(['ADMINISTRATOR']);

    const response = await postBackup(admin.token);
    await scheduler.drain();

    const id = backupSchema.parse(response.body).id;
    const logs = await prisma.auditLog.findMany({
      where: { entity: 'BackupRecord', entityId: id },
      orderBy: { sequence: 'asc' },
    });
    expect(logs.map((log) => log.action)).toEqual(['CREATE', 'STATE_CHANGE']);
    expect(logs[0]?.actor).toBe(admin.user.id);
    expect(
      JSON.stringify(logs, (_key, value: unknown) =>
        typeof value === 'bigint' ? value.toString() : value,
      ),
    ).not.toMatch(/PGPASSWORD|postgres:\/\//);
  }, 5000);

  it('rejects unknown body fields with 400 and creates nothing', async () => {
    const admin = await createActor(['ADMINISTRATOR']);

    const response = await request(app)
      .post('/backups')
      .set('Authorization', admin.authHeader)
      .send({ fileName: '../../etc/passwd' });

    expect(response.status).toBe(400);
    expect(await prisma.backupRecord.count()).toBe(0);
    expect(runner.calls).toEqual([]);
  }, 5000);

  it('requires authentication', async () => {
    const response = await request(app).post('/backups').send({});

    expect(response.status).toBe(401);
    expect(await prisma.backupRecord.count()).toBe(0);
  }, 5000);

  it('answers 403 without backup.ejecutar, including an actor with only backup.descargar', async () => {
    const teacher = await createActor(['TEACHER']);
    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'post',
      path: '/backups',
      authHeader: teacher.authHeader,
      actorId: teacher.user.id,
      expectedPermission: 'backup.ejecutar',
      body: {},
    });

    const role = await createRoleWithGrants(prisma, {
      name: 'Solo descarga de backups',
      grants: [{ permissionCode: 'backup.descargar', scope: 'GLOBAL' }],
    });
    const downloader = await createActor([role.code]);
    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'post',
      path: '/backups',
      authHeader: downloader.authHeader,
      actorId: downloader.user.id,
      expectedPermission: 'backup.ejecutar',
      body: {},
    });
    expect(await prisma.backupRecord.count()).toBe(0);
    expect(runner.calls).toEqual([]);
  }, 5000);

  it('answers 409 while another backup is in progress', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    await createBackupRecordFixture(prisma, { status: 'IN_PROGRESS', startedAt: new Date() });

    const response = await postBackup(admin.token);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CONFLICT');
    expect(runner.calls).toEqual([]);
  }, 5000);

  it('lets exactly one of several concurrent requests win, five rounds', async () => {
    const admin = await createActor(['ADMINISTRATOR']);

    for (let round = 0; round < 5; round += 1) {
      runner.hold();
      const responses = await Promise.all(Array.from({ length: 6 }, () => postBackup(admin.token)));

      expect(
        responses.filter((r) => r.status === 202),
        `round ${round}`,
      ).toHaveLength(1);
      expect(
        responses.filter((r) => r.status === 409),
        `round ${round}`,
      ).toHaveLength(5);

      runner.release();
      await scheduler.drain();
    }

    expect(await prisma.backupRecord.count({ where: { status: 'COMPLETED' } })).toBe(5);
    expect(await prisma.backupRecord.count({ where: { status: 'IN_PROGRESS' } })).toBe(0);
    expect(runner.calls).toHaveLength(5);
  }, 20000);
});
