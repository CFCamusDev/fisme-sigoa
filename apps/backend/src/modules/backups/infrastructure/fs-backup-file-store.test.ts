import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, symlink, utimes, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BackupFileMissingError } from '../domain/errors/backup-errors.js';
import { FsBackupFileStore } from './fs-backup-file-store.js';

async function readAll(stream: NodeJS.ReadableStream): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.from(chunk as Buffer));
  }
  return Buffer.concat(chunks).toString();
}

describe('FsBackupFileStore', () => {
  let root = '';
  let backupDir = '';
  let outside = '';
  let store: FsBackupFileStore;

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'sigoa-backup-store-'));
    backupDir = path.join(root, 'backups');
    outside = path.join(root, 'outside');
    await mkdir(backupDir, { recursive: true });
    await mkdir(outside, { recursive: true });
    store = new FsBackupFileStore(backupDir);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function put(subdirectory: string, fileName: string, content = 'dump') {
    await mkdir(path.join(backupDir, subdirectory), { recursive: true });
    await writeFile(path.join(backupDir, subdirectory, fileName), content);
  }

  it('lists daily weekly and monthly files and ignores last and partial', async () => {
    await put('daily', 'sigoa-20261201-020000.sql.gz', '12345');
    await put('weekly', 'sigoa-202649.sql.gz');
    await put('monthly', 'sigoa-202612.sql.gz');
    await put('last', 'sigoa-latest.sql.gz');
    await put('daily', 'sigoa-20261202-020000.sql.gz.partial');
    await put('manual', 'sigoa-manual-20261201-020000-id.sql.gz');
    await utimes(
      path.join(backupDir, 'daily', 'sigoa-20261201-020000.sql.gz'),
      new Date('2026-12-01T02:00:00.000Z'),
      new Date('2026-12-01T02:00:00.000Z'),
    );

    const files = await store.listAutomatic();

    expect(files.map((file) => file.fileName).sort()).toEqual([
      'sigoa-202612.sql.gz',
      'sigoa-202649.sql.gz',
      'sigoa-20261201-020000.sql.gz',
    ]);
    const daily = files.find((file) => file.fileName === 'sigoa-20261201-020000.sql.gz');
    expect(daily).toMatchObject({ sizeBytes: 5 });
    expect(daily?.modifiedAt.toISOString()).toBe('2026-12-01T02:00:00.000Z');
  }, 2000);

  it('returns an empty list when the directory does not exist', async () => {
    const missing = new FsBackupFileStore(path.join(root, 'does-not-exist'));

    await expect(missing.listAutomatic()).resolves.toEqual([]);
    await expect(missing.exists('sigoa-20261201-020000.sql.gz')).resolves.toBe(false);
    await expect(missing.open('sigoa-20261201-020000.sql.gz')).resolves.toBeNull();
  }, 2000);

  it('opens only regular files inside the backups directory', async () => {
    await put('manual', 'sigoa-manual-20261201-020000-id.sql.gz', 'manual-content');
    await put('daily', 'sigoa-20261201-020000.sql.gz', 'daily-content');

    const manual = await store.open('sigoa-manual-20261201-020000-id.sql.gz');
    const daily = await store.open('sigoa-20261201-020000.sql.gz');

    expect(manual?.sizeBytes).toBe('manual-content'.length);
    expect(await readAll(manual!.stream)).toBe('manual-content');
    expect(await readAll(daily!.stream)).toBe('daily-content');
    expect(await store.exists('sigoa-missing.sql.gz')).toBe(false);
    expect(await store.open('sigoa-missing.sql.gz')).toBeNull();
  }, 2000);

  it('rejects traversal and names with separators', async () => {
    await writeFile(path.join(outside, 'secret.sql.gz'), 'outside');
    await put('manual', 'sigoa-manual-20261201-020000-id.sql.gz');

    for (const name of [
      '../outside/secret.sql.gz',
      '..\\outside\\secret.sql.gz',
      'manual/sigoa-manual-20261201-020000-id.sql.gz',
      path.join(outside, 'secret.sql.gz'),
    ]) {
      expect(await store.exists(name), name).toBe(false);
      expect(await store.open(name), name).toBeNull();
    }
  }, 2000);

  it('rejects symbolic links', async () => {
    await writeFile(path.join(outside, 'target.sql.gz'), 'outside');
    // Una carpeta conocida que apunta fuera de `BACKUP_DIR` (en Windows, una unión).
    await symlink(outside, path.join(backupDir, 'daily'), 'junction');
    await mkdir(path.join(backupDir, 'weekly'), { recursive: true });
    let fileLinkCreated = false;
    try {
      await symlink(
        path.join(outside, 'target.sql.gz'),
        path.join(backupDir, 'weekly', 'linked.sql.gz'),
        'file',
      );
      fileLinkCreated = true;
    } catch {
      // Windows sin privilegio para enlaces de archivo: el caso de carpeta ya cubre el recorrido.
    }

    expect(await store.exists('target.sql.gz')).toBe(false);
    expect(await store.listAutomatic()).toEqual([]);
    if (fileLinkCreated) {
      expect(await store.exists('linked.sql.gz')).toBe(false);
    }
  }, 2000);

  it('computes the checksum by stream', async () => {
    await put('daily', 'sigoa-20261201-020000.sql.gz', 'checksum me');

    await expect(store.computeSha256('sigoa-20261201-020000.sql.gz')).resolves.toBe(
      createHash('sha256').update('checksum me').digest('hex'),
    );
    await expect(store.computeSha256('sigoa-missing.sql.gz')).rejects.toBeInstanceOf(
      BackupFileMissingError,
    );
  }, 2000);
});
