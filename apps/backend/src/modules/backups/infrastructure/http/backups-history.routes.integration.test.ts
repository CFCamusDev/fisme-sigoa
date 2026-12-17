import { backupPageSchema } from '@sigoa/shared';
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
import {
  createBackupRecordFixture,
  createBackupRequesterFixture,
} from '../../../../test/factories/backups.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { expectForbiddenWithoutPermission } from '../../../../test/http/expect-forbidden-without-permission.js';
import { createTestEnv } from '../../../../test/test-env.js';
import type { AutomaticBackupFile, BackupFileStore } from '../../domain/ports/backup-file-store.js';
import type { BackupRunner } from '../../domain/ports/backup-runner.js';

const unusedRunner: BackupRunner = {
  run: async () => ({ sizeBytes: 1, sha256: 'd'.repeat(64) }),
};

describe('GET /backups (PostgreSQL real, HU-072, T-072-20)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-backups-list',
  });
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(unitOfWork);

  let automaticFiles: AutomaticBackupFile[] = [];
  let missingFiles = new Set<string>();
  const fileStore: BackupFileStore = {
    exists: async (fileName) => !missingFiles.has(fileName),
    open: async () => null,
    listAutomatic: async () => automaticFiles,
    computeSha256: async () => 'e'.repeat(64),
  };

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        env,
        unitOfWork,
        auditLogger: auditServices.auditLogger,
        dbProvider: unitOfWork,
        emailSender: new InMemoryEmailSender(),
        backupRunner: unusedRunner,
        backupFileStore: fileStore,
      });
    },
  });

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
    automaticFiles = [];
    missingFiles = new Set();
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const getBackups = (token: string, query: Record<string, string> = {}) =>
    request(app).get('/backups').query(query).set('Authorization', `Bearer ${token}`);

  it('lists the history newest first with the automatic backups registered', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    const requesterId = await createBackupRequesterFixture(prisma, { names: 'Alba' });
    await createBackupRecordFixture(prisma, {
      fileName: 'sigoa-manual-old.sql.gz',
      startedAt: new Date('2026-12-01T02:00:00.000Z'),
      requestedById: requesterId,
    });
    automaticFiles = [
      {
        fileName: 'sigoa-20261205-020000.sql.gz',
        sizeBytes: 4096,
        modifiedAt: new Date('2026-12-05T02:00:00.000Z'),
      },
    ];

    const response = await getBackups(admin.token);

    expect(response.status).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const body = backupPageSchema.parse(response.body);
    expect(body.total).toBe(2);
    expect(body.items.map((item) => item.fileName)).toEqual([
      'sigoa-20261205-020000.sql.gz',
      'sigoa-manual-old.sql.gz',
    ]);
    expect(body.items[0]).toMatchObject({
      type: 'AUTOMATIC',
      status: 'COMPLETED',
      sizeBytes: 4096,
      requestedByName: null,
      fileAvailable: true,
    });
    expect(body.items[1]?.requestedByName).toContain('Alba');
    // Una segunda consulta no duplica el registro del automático.
    const again = backupPageSchema.parse((await getBackups(admin.token)).body);
    expect(again.total).toBe(2);
  }, 5000);

  it('shows an in-progress backup without size, checksum or end date', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    await createBackupRecordFixture(prisma, { status: 'IN_PROGRESS', startedAt: new Date() });

    const body = backupPageSchema.parse((await getBackups(admin.token)).body);

    expect(body.items[0]).toMatchObject({
      status: 'IN_PROGRESS',
      sizeBytes: null,
      sha256: null,
      completedAt: null,
      fileAvailable: false,
    });
  }, 5000);

  it('flags a completed backup whose file is no longer available', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    await createBackupRecordFixture(prisma, { fileName: 'sigoa-gone.sql.gz' });
    missingFiles.add('sigoa-gone.sql.gz');

    const body = backupPageSchema.parse((await getBackups(admin.token)).body);

    expect(body.items[0]).toMatchObject({ status: 'COMPLETED', fileAvailable: false });
  }, 5000);

  it('returns the new failure reasons', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    await createBackupRecordFixture(prisma, {
      status: 'FAILED',
      failureReason: 'TOOL_MISSING',
      startedAt: new Date('2026-12-03T02:00:00.000Z'),
    });
    await createBackupRecordFixture(prisma, {
      status: 'FAILED',
      failureReason: 'STORAGE_NOT_WRITABLE',
      startedAt: new Date('2026-12-02T02:00:00.000Z'),
    });
    await createBackupRecordFixture(prisma, {
      status: 'FAILED',
      failureReason: 'DATABASE_UNREACHABLE',
      startedAt: new Date('2026-12-01T02:00:00.000Z'),
    });

    const response = await getBackups(admin.token);

    expect(response.status).toBe(200);
    const body = backupPageSchema.parse(response.body);
    expect(body.items.map((item) => item.failureReason)).toEqual([
      'TOOL_MISSING',
      'STORAGE_NOT_WRITABLE',
      'DATABASE_UNREACHABLE',
    ]);
  }, 5000);

  it('paginates within the limits', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    for (let index = 0; index < 3; index += 1) {
      await createBackupRecordFixture(prisma);
    }

    const body = backupPageSchema.parse((await getBackups(admin.token, { pageSize: '2' })).body);

    expect(body).toMatchObject({ page: 1, pageSize: 2, total: 3 });
    expect(body.items).toHaveLength(2);
    const second = backupPageSchema.parse(
      (await getBackups(admin.token, { page: '2', pageSize: '2' })).body,
    );
    expect(second.items).toHaveLength(1);
  }, 5000);

  it('rejects out-of-range pagination and unknown parameters with 400', async () => {
    const admin = await createActor(['ADMINISTRATOR']);

    const invalidQueries: Record<string, string>[] = [
      { pageSize: '51' },
      { pageSize: '0' },
      { page: '0' },
      { sort: 'x' },
    ];
    for (const query of invalidQueries) {
      const response = await getBackups(admin.token, query);
      expect(response.status, JSON.stringify(query)).toBe(400);
    }
  }, 5000);

  it('requires authentication', async () => {
    expect((await request(app).get('/backups')).status).toBe(401);
  }, 5000);

  it('answers 403 without backup.descargar, including an actor with only backup.ejecutar', async () => {
    const teacher = await createActor(['TEACHER']);
    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'get',
      path: '/backups',
      authHeader: teacher.authHeader,
      actorId: teacher.user.id,
      expectedPermission: 'backup.descargar',
    });

    const role = await createRoleWithGrants(prisma, {
      name: 'Solo ejecucion de backups',
      grants: [{ permissionCode: 'backup.ejecutar', scope: 'GLOBAL' }],
    });
    const executor = await createActor([role.code]);
    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'get',
      path: '/backups',
      authHeader: executor.authHeader,
      actorId: executor.user.id,
      expectedPermission: 'backup.descargar',
    });
  }, 5000);
});
