import { Readable } from 'node:stream';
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
import type { BackupFileStore } from '../../domain/ports/backup-file-store.js';
import type { BackupRunner } from '../../domain/ports/backup-runner.js';

const unusedRunner: BackupRunner = {
  run: async () => ({ sizeBytes: 1, sha256: 'd'.repeat(64) }),
};

const FILE_NAME = 'sigoa-manual-20261201-020000-download.sql.gz';
const CONTENT = Buffer.from('contenido-ficticio-del-backup'.repeat(50));

describe('GET /backups/:id/descarga (PostgreSQL real, HU-072, T-072-21)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();

  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-backups-download',
  });
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(unitOfWork);

  let files = new Map<string, Buffer>();
  const opened: string[] = [];
  const fileStore: BackupFileStore = {
    exists: async (fileName) => files.has(fileName),
    open: async (fileName) => {
      const content = files.get(fileName);
      if (!content) {
        return null;
      }
      opened.push(fileName);
      return { sizeBytes: content.length, stream: Readable.from([content]) };
    },
    listAutomatic: async () => [],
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
    files = new Map([[FILE_NAME, CONTENT]]);
    opened.length = 0;
  });

  const createActor = (roles: string[]) =>
    createAuthenticatedActor({ prisma, jwtSecret: env.AUTH_JWT_SECRET, roles });

  const download = (token: string, id: string) =>
    request(app)
      .get(`/backups/${id}/descarga`)
      .set('Authorization', `Bearer ${token}`)
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      });

  it('streams the file with attachment headers and audits the download', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    const id = await createBackupRecordFixture(prisma, {
      fileName: FILE_NAME,
      sizeBytes: CONTENT.length,
    });

    const response = await download(admin.token, id);

    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('application/gzip');
    expect(response.headers['content-disposition']).toBe(`attachment; filename="${FILE_NAME}"`);
    expect(response.headers['content-length']).toBe(String(CONTENT.length));
    expect(response.headers['cache-control']).toBe('no-store');
    expect(Buffer.compare(response.body as Buffer, CONTENT)).toBe(0);

    const logs = await prisma.auditLog.findMany({
      where: { entity: 'BackupRecord', entityId: id, action: 'DOWNLOAD' },
    });
    expect(logs).toHaveLength(1);
    expect(logs[0]?.actor).toBe(admin.user.id);
  }, 5000);

  it('answers 404 for an unknown backup and does not audit a download', async () => {
    const admin = await createActor(['ADMINISTRATOR']);

    const response = await download(admin.token, 'does-not-exist');

    expect(response.status).toBe(404);
    expect(await prisma.auditLog.count({ where: { action: 'DOWNLOAD' } })).toBe(0);
    expect(opened).toEqual([]);
  }, 5000);

  it('answers 409 for a backup that is not completed', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    const inProgress = await createBackupRecordFixture(prisma, {
      status: 'IN_PROGRESS',
      startedAt: new Date(),
    });
    const failed = await createBackupRecordFixture(prisma, {
      status: 'FAILED',
      failureReason: 'DUMP_FAILED',
      completedAt: new Date(),
    });

    expect((await download(admin.token, inProgress)).status).toBe(409);
    expect((await download(admin.token, failed)).status).toBe(409);
    expect(await prisma.auditLog.count({ where: { action: 'DOWNLOAD' } })).toBe(0);
  }, 5000);

  it('answers 404 when the file no longer exists', async () => {
    const admin = await createActor(['ADMINISTRATOR']);
    const id = await createBackupRecordFixture(prisma, { fileName: 'sigoa-gone.sql.gz' });

    const response = await download(admin.token, id);

    expect(response.status).toBe(404);
    expect(await prisma.auditLog.count({ where: { action: 'DOWNLOAD' } })).toBe(0);
  }, 5000);

  it('rejects a malformed identifier with 400', async () => {
    const admin = await createActor(['ADMINISTRATOR']);

    const response = await download(admin.token, 'x'.repeat(41));

    expect(response.status).toBe(400);
    expect(opened).toEqual([]);
  }, 5000);

  it('never serves a path chosen by the client', async () => {
    const admin = await createActor(['ADMINISTRATOR']);

    const response = await download(admin.token, encodeURIComponent('../../etc/passwd'));

    expect([400, 404]).toContain(response.status);
    expect(opened).toEqual([]);
  }, 5000);

  it('requires authentication', async () => {
    const id = await createBackupRecordFixture(prisma, { fileName: FILE_NAME });

    expect((await request(app).get(`/backups/${id}/descarga`)).status).toBe(401);
  }, 5000);

  it('answers 403 without backup.descargar, including an actor with only backup.ejecutar', async () => {
    const id = await createBackupRecordFixture(prisma, { fileName: FILE_NAME });
    const teacher = await createActor(['TEACHER']);
    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'get',
      path: `/backups/${id}/descarga`,
      authHeader: teacher.authHeader,
      actorId: teacher.user.id,
      expectedPermission: 'backup.descargar',
    });

    const role = await createRoleWithGrants(prisma, {
      name: 'Solo ejecucion de backups descarga',
      grants: [{ permissionCode: 'backup.ejecutar', scope: 'GLOBAL' }],
    });
    const executor = await createActor([role.code]);
    await expectForbiddenWithoutPermission({
      app,
      prisma,
      method: 'get',
      path: `/backups/${id}/descarga`,
      authHeader: executor.authHeader,
      actorId: executor.user.id,
      expectedPermission: 'backup.descargar',
    });
    expect(opened).toEqual([]);
  }, 5000);
});
