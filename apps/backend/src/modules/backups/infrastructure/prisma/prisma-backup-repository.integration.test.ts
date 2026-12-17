import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BackupInProgressError } from '../../domain/errors/backup-errors.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createBackupRecordFixture,
  createBackupRequesterFixture,
} from '../../../../test/factories/backups.js';
import { PrismaBackupRepository } from './prisma-backup-repository.js';

const CONCURRENCY = 8;
const ROUNDS = 5;

function startInput(requestedById: string) {
  const id = randomUUID().replaceAll('-', '');
  return {
    id,
    fileName: `sigoa-manual-test-${id}.sql.gz`,
    startedAt: new Date('2026-12-01T02:00:00.000Z'),
    requestedById,
  };
}

describe('PrismaBackupRepository', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const repository = new PrismaBackupRepository({ get: () => prisma });

  it('persists and reads an in-progress record with null size and checksum', async () => {
    const userId = await createBackupRequesterFixture(prisma, {
      names: 'Alba',
      firstSurname: 'Prueba',
      secondSurname: null,
    });

    const created = await repository.createInProgress(startInput(userId));
    const found = await repository.findById(created.id);

    expect(found).toMatchObject({
      type: 'MANUAL',
      status: 'IN_PROGRESS',
      sizeBytes: null,
      sha256: null,
      completedAt: null,
      failureReason: null,
      requestedById: userId,
      requestedByName: 'Alba Prueba',
    });
  }, 10_000);

  it('rejects a second in-progress record with a typed error', async () => {
    const userId = await createBackupRequesterFixture(prisma);
    await repository.createInProgress(startInput(userId));

    await expect(repository.createInProgress(startInput(userId))).rejects.toBeInstanceOf(
      BackupInProgressError,
    );
    expect(await prisma.backupRecord.count()).toBe(1);
  }, 10_000);

  it('rejects a completed record without size, checksum or end date', async () => {
    await expect(
      createBackupRecordFixture(prisma, { status: 'COMPLETED', sizeBytes: null }),
    ).rejects.toThrow();
    await expect(
      createBackupRecordFixture(prisma, { status: 'COMPLETED', sha256: null }),
    ).rejects.toThrow();
    await expect(
      createBackupRecordFixture(prisma, { status: 'COMPLETED', completedAt: null }),
    ).rejects.toThrow();
    await expect(
      createBackupRecordFixture(prisma, { status: 'FAILED', failureReason: null }),
    ).rejects.toThrow();
  }, 10_000);

  it('lets exactly one of N concurrent in-progress inserts win', async () => {
    const userId = await createBackupRequesterFixture(prisma);

    for (let round = 0; round < ROUNDS; round += 1) {
      const results = await Promise.allSettled(
        Array.from({ length: CONCURRENCY }, () => repository.createInProgress(startInput(userId))),
      );
      const winners = results.filter((result) => result.status === 'fulfilled');
      const losers = results.filter((result) => result.status === 'rejected');

      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(CONCURRENCY - 1);
      for (const loser of losers) {
        expect(loser.reason).toBeInstanceOf(BackupInProgressError);
      }

      const winner = winners[0];
      if (winner?.status !== 'fulfilled') {
        throw new Error('expected one winner');
      }
      // Libera el cupo para la ronda siguiente.
      await repository.failIfInProgress({
        id: winner.value.id,
        reason: 'INTERRUPTED',
        completedAt: new Date('2026-12-01T02:05:00.000Z'),
      });
    }
    expect(await prisma.backupRecord.count()).toBe(ROUNDS);
  }, 30_000);

  it('lets exactly one of N concurrent completions win', async () => {
    const userId = await createBackupRequesterFixture(prisma);

    for (let round = 0; round < ROUNDS; round += 1) {
      const record = await repository.createInProgress(startInput(userId));
      const outcomes = await Promise.all(
        Array.from({ length: CONCURRENCY }, (_, index) =>
          index % 2 === 0
            ? repository.completeIfInProgress({
                id: record.id,
                sizeBytes: 2048,
                sha256: 'b'.repeat(64),
                completedAt: new Date('2026-12-01T02:05:00.000Z'),
              })
            : repository.failIfInProgress({
                id: record.id,
                reason: 'DUMP_FAILED',
                completedAt: new Date('2026-12-01T02:05:00.000Z'),
              }),
        ),
      );

      expect(outcomes.filter(Boolean)).toHaveLength(1);
      const final = await repository.findById(record.id);
      expect(['COMPLETED', 'FAILED']).toContain(final?.status);
    }
  }, 30_000);

  it('inserts each automatic backup once under concurrent syncs', async () => {
    const entries = ['a', 'b', 'c'].map((letter) => ({
      id: randomUUID().replaceAll('-', ''),
      fileName: `sigoa-daily-${letter}.sql.gz`,
      sizeBytes: 4096,
      sha256: 'c'.repeat(64),
      startedAt: new Date('2026-12-01T02:00:00.000Z'),
    }));

    for (let round = 0; round < ROUNDS; round += 1) {
      const batches = await Promise.all(
        Array.from({ length: CONCURRENCY }, () =>
          repository.insertAutomaticIfAbsent(
            entries.map((entry) => ({ ...entry, id: randomUUID().replaceAll('-', '') })),
          ),
        ),
      );
      const inserted = batches.flat();

      // Solo la primera ronda inserta; las demás no deben duplicar nada.
      expect(inserted).toHaveLength(round === 0 ? entries.length : 0);
      expect(await prisma.backupRecord.count()).toBe(entries.length);
    }
    const existing = await repository.findExistingFileNames([
      'sigoa-daily-a.sql.gz',
      'sigoa-daily-z.sql.gz',
    ]);
    expect([...existing]).toEqual(['sigoa-daily-a.sql.gz']);
  }, 30_000);

  it('pages newest first with the total', async () => {
    for (let day = 1; day <= 3; day += 1) {
      await createBackupRecordFixture(prisma, {
        startedAt: new Date(Date.UTC(2026, 11, day, 2, 0, 0)),
      });
    }

    const page = await repository.findPage({ skip: 1, take: 1 });

    expect(page.total).toBe(3);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.startedAt.toISOString()).toBe('2026-12-02T02:00:00.000Z');
  }, 10_000);

  it('fails only the in-progress records older than the threshold', async () => {
    const userId = await createBackupRequesterFixture(prisma);
    const stale = await repository.createInProgress({
      ...startInput(userId),
      startedAt: new Date('2026-12-01T00:00:00.000Z'),
    });

    const failed = await repository.failStaleInProgress(
      new Date('2026-12-01T01:00:00.000Z'),
      new Date('2026-12-01T03:00:00.000Z'),
    );
    const untouched = await repository.failStaleInProgress(
      new Date('2026-11-30T00:00:00.000Z'),
      new Date('2026-12-01T03:00:00.000Z'),
    );

    expect(failed.map((row) => row.id)).toEqual([stale.id]);
    expect(failed[0]).toMatchObject({ status: 'FAILED', failureReason: 'INTERRUPTED' });
    expect(untouched).toEqual([]);
  }, 10_000);
});
