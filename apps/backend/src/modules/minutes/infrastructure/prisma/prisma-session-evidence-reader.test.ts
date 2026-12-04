import { describe, expect, it, vi } from 'vitest';
import type {
  DbProvider,
  PrismaClientOrTx,
} from '../../../../shared/prisma/prisma-unit-of-work.js';
import { computeSha256 } from '../../../../shared/storage/file-hash.js';
import {
  FileStorageUnavailableError,
  type FileStorage,
} from '../../../../shared/storage/file-storage.js';
import { InMemoryFileStorage } from '../../../../shared/storage/in-memory-file-storage.js';
import {
  MinutesEvidenceIntegrityError,
  MinutesEvidenceUnavailableError,
} from '../../domain/errors/index.js';
import { PrismaSessionEvidenceReader } from './prisma-session-evidence-reader.js';

function createFakeDbProvider(
  rows: readonly { id: string; storedFile: { publicId: string; sha256: string } | null }[],
): DbProvider {
  const db = {
    evidence: {
      findMany: vi.fn(async () => rows),
    },
  } as unknown as PrismaClientOrTx;

  return {
    get: () => db,
  };
}

describe('PrismaSessionEvidenceReader (HU-093)', () => {
  it('reads image bytes in order and reports missing evidences', async () => {
    const fileStorage = new InMemoryFileStorage();
    const img1 = Buffer.from('jpeg-1');
    const stored1 = await fileStorage.upload({
      content: img1,
      originalName: '1.jpg',
      mimeType: 'image/jpeg',
    });

    const dbProvider = createFakeDbProvider([
      { id: 'ev-1', storedFile: { publicId: stored1.publicId, sha256: stored1.sha256 } },
    ]);
    const reader = new PrismaSessionEvidenceReader(dbProvider, fileStorage);

    const result = await reader.readContent([
      { evidenceId: 'ev-1', mimeType: 'image/jpeg', sha256: stored1.sha256 },
      { evidenceId: 'ev-missing', mimeType: 'image/png', sha256: 'b'.repeat(64) },
    ]);

    expect(result.items).toEqual([{ evidenceId: 'ev-1', mimeType: 'image/jpeg', content: img1 }]);
    expect(result.missingIds).toEqual(['ev-missing']);
  });

  it('throws MinutesEvidenceIntegrityError (502) when the sha256 does not match', async () => {
    const fileStorage = new InMemoryFileStorage();
    const stored = await fileStorage.upload({
      content: Buffer.from('real-bytes'),
      originalName: '1.jpg',
      mimeType: 'image/jpeg',
    });

    const dbProvider = createFakeDbProvider([
      { id: 'ev-1', storedFile: { publicId: stored.publicId, sha256: stored.sha256 } },
    ]);
    const reader = new PrismaSessionEvidenceReader(dbProvider, fileStorage);

    await expect(
      reader.readContent([
        { evidenceId: 'ev-1', mimeType: 'image/jpeg', sha256: computeSha256(Buffer.from('other')) },
      ]),
    ).rejects.toBeInstanceOf(MinutesEvidenceIntegrityError);
  });

  it('throws MinutesEvidenceUnavailableError (503) when storage fails', async () => {
    const fileStorage: FileStorage = {
      upload: vi.fn(),
      getUrl: vi.fn(),
      delete: vi.fn(),
      download: vi.fn(async () => {
        throw new FileStorageUnavailableError();
      }),
    };
    const dbProvider = createFakeDbProvider([
      { id: 'ev-1', storedFile: { publicId: 'pub-1', sha256: 'a'.repeat(64) } },
    ]);
    const reader = new PrismaSessionEvidenceReader(dbProvider, fileStorage);

    await expect(
      reader.readContent([{ evidenceId: 'ev-1', mimeType: 'image/jpeg', sha256: 'a'.repeat(64) }]),
    ).rejects.toBeInstanceOf(MinutesEvidenceUnavailableError);
  });
});
