import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { BackupRecordProps } from '../domain/entities/backup-record.js';
import type { BackupAccessChecker } from '../domain/ports/backup-access-checker.js';
import type { BackupFileStore } from '../domain/ports/backup-file-store.js';
import type { BackupLogger } from '../domain/ports/backup-logger.js';
import type { BackupRepository } from '../domain/ports/backup-repository.js';
import { ListBackupsUseCase } from './list-backups.js';

const SHA = 'c'.repeat(64);

function record(overrides: Partial<BackupRecordProps> = {}): BackupRecordProps {
  return {
    id: 'backup-1',
    type: 'MANUAL',
    status: 'COMPLETED',
    fileName: 'sigoa-manual-20261201-020000-backup-1.sql.gz',
    sizeBytes: 2048,
    sha256: SHA,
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
  const logger = mock<BackupLogger>();
  const auditLogger = new InMemoryAuditLogger();
  const unitOfWork: UnitOfWork = { run: (work) => work() };
  repository.findPage.mockResolvedValue({ items: [], total: 0 });
  repository.findExistingFileNames.mockResolvedValue(new Set());
  repository.insertAutomaticIfAbsent.mockResolvedValue([]);
  fileStore.listAutomatic.mockResolvedValue([]);
  fileStore.exists.mockResolvedValue(true);
  fileStore.computeSha256.mockResolvedValue(SHA);
  let sequence = 0;
  const useCase = new ListBackupsUseCase({
    accessChecker,
    repository,
    fileStore,
    unitOfWork,
    auditLogger,
    logger,
    idGenerator: () => `auto-${(sequence += 1)}`,
  });
  return { useCase, accessChecker, repository, fileStore, logger, auditLogger };
}

const command = { actorId: 'admin-1', page: 1, pageSize: 20 };

describe('ListBackupsUseCase', () => {
  it('lists the history newest first with pagination', async () => {
    const context = setup();
    const newer = record({ id: 'b-2', startedAt: new Date('2026-12-02T02:00:00.000Z') });
    context.repository.findPage.mockResolvedValue({ items: [newer, record()], total: 12 });

    const page = await context.useCase.execute({ ...command, page: 2, pageSize: 10 });

    expect(context.accessChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'admin-1',
      permission: 'backup.descargar',
      scope: 'GLOBAL',
    });
    expect(context.repository.findPage).toHaveBeenCalledWith({ skip: 10, take: 10 });
    expect(page).toMatchObject({ page: 2, pageSize: 10, total: 12 });
    expect(page.items.map((item) => item.id)).toEqual(['b-2', 'backup-1']);
    expect(page.items[0]).toMatchObject({ requestedByName: 'Alba Prueba', fileAvailable: true });
  });

  it('registers automatic backups found in the directory once', async () => {
    const context = setup();
    const known = {
      fileName: 'sigoa-20261130-020000.sql.gz',
      sizeBytes: 100,
      modifiedAt: new Date('2026-11-30T02:00:00.000Z'),
    };
    const fresh = {
      fileName: 'sigoa-20261201-020000.sql.gz',
      sizeBytes: 200,
      modifiedAt: new Date('2026-12-01T02:00:00.000Z'),
    };
    context.fileStore.listAutomatic.mockResolvedValue([known, fresh]);
    context.repository.findExistingFileNames.mockResolvedValue(new Set([known.fileName]));
    context.repository.insertAutomaticIfAbsent.mockImplementation(async (entries) =>
      entries.map((entry) =>
        record({
          id: entry.id,
          type: 'AUTOMATIC',
          fileName: entry.fileName,
          sizeBytes: entry.sizeBytes,
          sha256: entry.sha256,
          startedAt: entry.startedAt,
          completedAt: entry.startedAt,
          requestedById: null,
          requestedByName: null,
        }),
      ),
    );

    await context.useCase.execute(command);

    // Solo se calcula la huella de lo que todavía no tiene registro.
    expect(context.fileStore.computeSha256).toHaveBeenCalledTimes(1);
    expect(context.fileStore.computeSha256).toHaveBeenCalledWith(fresh.fileName);
    expect(context.repository.insertAutomaticIfAbsent).toHaveBeenCalledWith([
      {
        id: 'auto-1',
        fileName: fresh.fileName,
        sizeBytes: 200,
        sha256: SHA,
        startedAt: fresh.modifiedAt,
      },
    ]);
    expect(context.auditLogger.events).toEqual([
      expect.objectContaining({
        action: 'CREATE',
        entity: 'BackupRecord',
        entityId: 'auto-1',
        actor: 'system',
        before: null,
        after: expect.objectContaining({ type: 'AUTOMATIC', requestedByName: null }),
      }),
    ]);
  });

  it('does not audit automatic backups another request already registered', async () => {
    const context = setup();
    context.fileStore.listAutomatic.mockResolvedValue([
      {
        fileName: 'sigoa-20261201-020000.sql.gz',
        sizeBytes: 200,
        modifiedAt: new Date('2026-12-01T02:00:00.000Z'),
      },
    ]);
    // Otra consulta simultánea insertó primero: la inserción idempotente no devuelve filas.
    context.repository.insertAutomaticIfAbsent.mockResolvedValue([]);

    await context.useCase.execute(command);

    expect(context.auditLogger.events).toHaveLength(0);
  });

  it('ignores files whose names are not valid backup names', async () => {
    const context = setup();
    const modifiedAt = new Date('2026-12-01T02:00:00.000Z');
    context.fileStore.listAutomatic.mockResolvedValue([
      { fileName: '../escape.sql.gz', sizeBytes: 1, modifiedAt },
      { fileName: 'sigoa.sql.gz.tmp', sizeBytes: 1, modifiedAt },
    ]);

    await context.useCase.execute(command);

    expect(context.repository.findExistingFileNames).not.toHaveBeenCalled();
    expect(context.repository.insertAutomaticIfAbsent).not.toHaveBeenCalled();
  });

  it('flags files that are no longer available', async () => {
    const context = setup();
    const inProgress = record({
      id: 'b-3',
      status: 'IN_PROGRESS',
      sizeBytes: null,
      sha256: null,
      completedAt: null,
    });
    context.repository.findPage.mockResolvedValue({ items: [record(), inProgress], total: 2 });
    context.fileStore.exists.mockResolvedValue(false);

    const page = await context.useCase.execute(command);

    expect(page.items.map((item) => item.fileAvailable)).toEqual([false, false]);
    // Un backup en curso no tiene archivo que comprobar.
    expect(context.fileStore.exists).toHaveBeenCalledTimes(1);
  });

  it('accepts a page with null size and checksum', async () => {
    const context = setup();
    context.repository.findPage.mockResolvedValue({
      items: [
        record({
          status: 'FAILED',
          failureReason: 'TIMEOUT',
          sizeBytes: null,
          sha256: null,
          requestedByName: null,
        }),
      ],
      total: 1,
    });

    const page = await context.useCase.execute(command);

    expect(page.items[0]).toMatchObject({
      status: 'FAILED',
      sizeBytes: null,
      sha256: null,
      failureReason: 'TIMEOUT',
      fileAvailable: false,
    });
  });

  it('keeps listing when the backups directory cannot be read', async () => {
    const context = setup();
    context.fileStore.listAutomatic.mockRejectedValue(new Error('EACCES'));
    context.repository.findPage.mockResolvedValue({ items: [record()], total: 1 });

    const page = await context.useCase.execute(command);

    expect(page.items).toHaveLength(1);
    expect(context.logger.error).toHaveBeenCalledTimes(1);
  });

  it('denies without backup.descargar and reads nothing', async () => {
    const context = setup();
    context.accessChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(context.useCase.execute(command)).rejects.toBeInstanceOf(ForbiddenError);

    expect(context.fileStore.listAutomatic).not.toHaveBeenCalled();
    expect(context.repository.findPage).not.toHaveBeenCalled();
  });
});
