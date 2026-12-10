import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { BackupRecordProps } from '../domain/entities/backup-record.js';
import { BackupInProgressError, BackupRunFailedError } from '../domain/errors/backup-errors.js';
import type { BackupAccessChecker } from '../domain/ports/backup-access-checker.js';
import type { BackupJobScheduler } from '../domain/ports/backup-job-scheduler.js';
import type { BackupLogger } from '../domain/ports/backup-logger.js';
import type { BackupRepository } from '../domain/ports/backup-repository.js';
import type { BackupRunner } from '../domain/ports/backup-runner.js';
import { ExecuteManualBackupUseCase } from './execute-manual-backup.js';

const NOW = new Date('2026-12-01T02:00:00.000Z');
const STALE_AFTER_MS = 30 * 60 * 1000;
const SHA = 'a'.repeat(64);

function inProgressRecord(overrides: Partial<BackupRecordProps> = {}): BackupRecordProps {
  return {
    id: 'backup-1',
    type: 'MANUAL',
    status: 'IN_PROGRESS',
    fileName: 'sigoa-manual-20261201-020000-backup-1.sql.gz',
    sizeBytes: null,
    sha256: null,
    startedAt: NOW,
    completedAt: null,
    requestedById: 'admin-1',
    requestedByName: 'Alba Prueba',
    failureReason: null,
    ...overrides,
  };
}

/** Retiene los trabajos hasta que la prueba los ejecuta, para comprobar el estado «en curso». */
class ManualScheduler implements BackupJobScheduler {
  readonly jobs: Array<() => Promise<void>> = [];

  schedule(job: () => Promise<void>): void {
    this.jobs.push(job);
  }

  async runAll(): Promise<void> {
    await Promise.all(this.jobs.splice(0).map((job) => job()));
  }
}

function setup() {
  const accessChecker = mock<BackupAccessChecker>();
  const repository = mock<BackupRepository>();
  const runner = mock<BackupRunner>();
  const logger = mock<BackupLogger>();
  const auditLogger = new InMemoryAuditLogger();
  const scheduler = new ManualScheduler();
  let transactions = 0;
  const unitOfWork: UnitOfWork = {
    async run(work) {
      transactions += 1;
      return work();
    },
  };
  repository.failStaleInProgress.mockResolvedValue([]);
  repository.createInProgress.mockImplementation(async (input) =>
    inProgressRecord({ id: input.id, fileName: input.fileName, startedAt: input.startedAt }),
  );
  repository.completeIfInProgress.mockResolvedValue(true);
  repository.failIfInProgress.mockResolvedValue(true);
  runner.run.mockResolvedValue({ sizeBytes: 4096, sha256: SHA });

  const useCase = new ExecuteManualBackupUseCase({
    accessChecker,
    repository,
    runner,
    scheduler,
    unitOfWork,
    auditLogger,
    logger,
    staleAfterMs: STALE_AFTER_MS,
    idGenerator: () => 'backup-1',
    clock: () => NOW,
  });
  return {
    useCase,
    accessChecker,
    repository,
    runner,
    logger,
    auditLogger,
    scheduler,
    transactions: () => transactions,
  };
}

const command = { actorId: 'admin-1', ip: '203.0.113.7' };

describe('ExecuteManualBackupUseCase', () => {
  it('creates an in-progress record, audits it and schedules the dump', async () => {
    const context = setup();

    const result = await context.useCase.execute(command);

    expect(context.accessChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'admin-1',
      permission: 'backup.ejecutar',
      scope: 'GLOBAL',
    });
    expect(result).toMatchObject({
      id: 'backup-1',
      type: 'MANUAL',
      status: 'IN_PROGRESS',
      fileName: 'sigoa-manual-20261201-020000-backup-1.sql.gz',
      sizeBytes: null,
      sha256: null,
      completedAt: null,
      fileAvailable: false,
    });
    expect(context.auditLogger.events).toEqual([
      expect.objectContaining({
        action: 'CREATE',
        entity: 'BackupRecord',
        entityId: 'backup-1',
        actor: 'admin-1',
        ip: '203.0.113.7',
        before: null,
        after: expect.objectContaining({ status: 'IN_PROGRESS' }),
      }),
    ]);
    // El volcado todavía no corrió: el job está retenido.
    expect(context.scheduler.jobs).toHaveLength(1);
    expect(context.runner.run).not.toHaveBeenCalled();
  });

  it('denies without backup.ejecutar and changes nothing', async () => {
    const context = setup();
    context.accessChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(context.useCase.execute(command)).rejects.toBeInstanceOf(ForbiddenError);

    expect(context.transactions()).toBe(0);
    expect(context.repository.createInProgress).not.toHaveBeenCalled();
    expect(context.scheduler.jobs).toHaveLength(0);
    expect(context.auditLogger.events).toHaveLength(0);
  });

  it('rejects a second backup while one is in progress', async () => {
    const context = setup();
    context.repository.createInProgress.mockRejectedValue(new BackupInProgressError());

    await expect(context.useCase.execute(command)).rejects.toBeInstanceOf(BackupInProgressError);

    expect(context.scheduler.jobs).toHaveLength(0);
    expect(context.runner.run).not.toHaveBeenCalled();
    expect(context.auditLogger.events.filter((event) => event.action === 'CREATE')).toHaveLength(0);
  });

  it('fails stale in-progress records before starting', async () => {
    const context = setup();
    const interrupted = inProgressRecord({
      id: 'old-1',
      status: 'FAILED',
      failureReason: 'INTERRUPTED',
      startedAt: new Date('2026-11-30T00:00:00.000Z'),
      completedAt: NOW,
    });
    context.repository.failStaleInProgress.mockResolvedValue([interrupted]);

    await context.useCase.execute(command);

    expect(context.repository.failStaleInProgress).toHaveBeenCalledWith(
      new Date(NOW.getTime() - STALE_AFTER_MS),
      NOW,
    );
    expect(context.auditLogger.events.map((event) => [event.action, event.entityId])).toEqual([
      ['STATE_CHANGE', 'old-1'],
      ['CREATE', 'backup-1'],
    ]);
    expect(context.auditLogger.events[0]).toMatchObject({
      actor: 'system',
      before: expect.objectContaining({ status: 'IN_PROGRESS' }),
      after: expect.objectContaining({ status: 'FAILED', failureReason: 'INTERRUPTED' }),
    });
  });

  it('completes the record with size and checksum and audits the state change', async () => {
    const context = setup();
    await context.useCase.execute(command);

    await context.scheduler.runAll();

    expect(context.runner.run).toHaveBeenCalledWith({
      fileName: 'sigoa-manual-20261201-020000-backup-1.sql.gz',
    });
    expect(context.repository.completeIfInProgress).toHaveBeenCalledWith({
      id: 'backup-1',
      sizeBytes: 4096,
      sha256: SHA,
      completedAt: NOW,
    });
    expect(context.auditLogger.events.at(-1)).toMatchObject({
      action: 'STATE_CHANGE',
      entity: 'BackupRecord',
      entityId: 'backup-1',
      actor: 'admin-1',
      ip: '203.0.113.7',
      before: expect.objectContaining({ status: 'IN_PROGRESS', sizeBytes: null }),
      after: expect.objectContaining({
        status: 'COMPLETED',
        sizeBytes: 4096,
        sha256: SHA,
        fileAvailable: true,
      }),
    });
  });

  it('marks the record failed with a sanitized reason when the dump fails', async () => {
    const context = setup();
    context.runner.run.mockRejectedValue(
      new Error('pg_dump: connection to postgresql://user:secret@db:5432/app failed'),
    );
    await context.useCase.execute(command);

    await context.scheduler.runAll();

    expect(context.repository.failIfInProgress).toHaveBeenCalledWith({
      id: 'backup-1',
      reason: 'DUMP_FAILED',
      completedAt: NOW,
    });
    expect(context.repository.completeIfInProgress).not.toHaveBeenCalled();
    expect(JSON.stringify(context.auditLogger.events)).not.toContain('secret');
    expect(context.auditLogger.events.at(-1)).toMatchObject({
      action: 'STATE_CHANGE',
      after: expect.objectContaining({ status: 'FAILED', failureReason: 'DUMP_FAILED' }),
    });
    expect(context.logger.error).toHaveBeenCalledTimes(1);
  });

  it('keeps the timeout reason of a typed run failure', async () => {
    const context = setup();
    context.runner.run.mockRejectedValue(new BackupRunFailedError('TIMEOUT'));
    await context.useCase.execute(command);

    await context.scheduler.runAll();

    expect(context.repository.failIfInProgress).toHaveBeenCalledWith(
      expect.objectContaining({ reason: 'TIMEOUT' }),
    );
  });

  it('does not audit twice when the record was already closed', async () => {
    const context = setup();
    context.repository.completeIfInProgress.mockResolvedValue(false);
    await context.useCase.execute(command);
    const auditedBefore = context.auditLogger.events.length;

    await context.scheduler.runAll();

    expect(context.auditLogger.events).toHaveLength(auditedBefore);
  });

  it('logs and swallows a failure while finalizing so the job never rejects', async () => {
    const context = setup();
    context.repository.completeIfInProgress.mockRejectedValue(new Error('db down'));
    await context.useCase.execute(command);

    await expect(context.scheduler.runAll()).resolves.toBeUndefined();

    expect(context.logger.error).toHaveBeenCalledTimes(1);
  });
});
