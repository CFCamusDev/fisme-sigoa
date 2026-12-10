import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { BackupRecordProps } from '../domain/entities/backup-record.js';
import {
  BackupFileMissingError,
  BackupNotCompletedError,
  BackupNotFoundError,
} from '../domain/errors/backup-errors.js';
import type { BackupAccessChecker } from '../domain/ports/backup-access-checker.js';
import type { BackupFileStore } from '../domain/ports/backup-file-store.js';
import type { BackupRepository } from '../domain/ports/backup-repository.js';
import { DownloadBackupUseCase } from './download-backup.js';

function completedRecord(overrides: Partial<BackupRecordProps> = {}): BackupRecordProps {
  return {
    id: 'backup-1',
    type: 'MANUAL',
    status: 'COMPLETED',
    fileName: 'sigoa-manual-20261201-020000-backup-1.sql.gz',
    sizeBytes: 2048,
    sha256: 'd'.repeat(64),
    startedAt: new Date('2026-12-01T02:00:00.000Z'),
    completedAt: new Date('2026-12-01T02:00:05.000Z'),
    requestedById: 'admin-1',
    requestedByName: 'Alba Prueba',
    failureReason: null,
    ...overrides,
  };
}

function setup() {
  const accessChecker = mock<BackupAccessChecker>();
  const repository = mock<BackupRepository>();
  const fileStore = mock<BackupFileStore>();
  const auditLogger = new InMemoryAuditLogger();
  const unitOfWork: UnitOfWork = { run: (work) => work() };
  repository.findById.mockResolvedValue(completedRecord());
  fileStore.exists.mockResolvedValue(true);
  fileStore.open.mockResolvedValue({ sizeBytes: 2048, stream: Readable.from(['dump']) });
  const useCase = new DownloadBackupUseCase({
    accessChecker,
    repository,
    fileStore,
    unitOfWork,
    auditLogger,
  });
  return { useCase, accessChecker, repository, fileStore, auditLogger };
}

const command = { actorId: 'admin-1', backupId: 'backup-1', ip: '203.0.113.7' };

describe('DownloadBackupUseCase', () => {
  it('audits the download and returns the file', async () => {
    const context = setup();

    const result = await context.useCase.execute(command);

    expect(context.accessChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'admin-1',
      permission: 'backup.descargar',
      scope: 'GLOBAL',
    });
    expect(result).toMatchObject({
      fileName: 'sigoa-manual-20261201-020000-backup-1.sql.gz',
      sizeBytes: 2048,
    });
    expect(context.auditLogger.events).toEqual([
      expect.objectContaining({
        action: 'DOWNLOAD',
        entity: 'BackupRecord',
        entityId: 'backup-1',
        actor: 'admin-1',
        ip: '203.0.113.7',
        before: null,
        after: expect.objectContaining({ id: 'backup-1', status: 'COMPLETED' }),
      }),
    ]);
    const stream = await result.open();
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.from(chunk as Buffer));
    }
    expect(Buffer.concat(chunks).toString()).toBe('dump');
    expect(context.fileStore.open).toHaveBeenCalledWith(
      'sigoa-manual-20261201-020000-backup-1.sql.gz',
    );
  });

  it('rejects a backup that is not completed and audits nothing', async () => {
    const context = setup();
    for (const status of ['IN_PROGRESS', 'FAILED'] as const) {
      context.repository.findById.mockResolvedValue(
        completedRecord({ status, sizeBytes: null, sha256: null, completedAt: null }),
      );

      await expect(context.useCase.execute(command)).rejects.toBeInstanceOf(
        BackupNotCompletedError,
      );
    }
    expect(context.auditLogger.events).toHaveLength(0);
  });

  it('fails when the file is missing and audits nothing', async () => {
    const context = setup();
    context.fileStore.exists.mockResolvedValue(false);

    await expect(context.useCase.execute(command)).rejects.toBeInstanceOf(BackupFileMissingError);

    expect(context.auditLogger.events).toHaveLength(0);
  });

  it('fails when the file disappears between the audit and the transfer', async () => {
    const context = setup();
    context.fileStore.open.mockResolvedValue(null);
    const result = await context.useCase.execute(command);

    await expect(result.open()).rejects.toBeInstanceOf(BackupFileMissingError);
  });

  it('rejects an unknown backup', async () => {
    const context = setup();
    context.repository.findById.mockResolvedValue(null);

    await expect(context.useCase.execute(command)).rejects.toBeInstanceOf(BackupNotFoundError);

    expect(context.fileStore.exists).not.toHaveBeenCalled();
    expect(context.auditLogger.events).toHaveLength(0);
  });

  it('denies without backup.descargar and reads nothing', async () => {
    const context = setup();
    context.accessChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(context.useCase.execute(command)).rejects.toBeInstanceOf(ForbiddenError);

    expect(context.repository.findById).not.toHaveBeenCalled();
    expect(context.auditLogger.events).toHaveLength(0);
  });
});
