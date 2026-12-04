import { EVIDENCE_MAX_PER_SESSION } from '@sigoa/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { computeSha256 } from '../../../../shared/storage/file-hash.js';
import { InMemoryFileStorage } from '../../../../shared/storage/in-memory-file-storage.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { PrismaSessionEvidenceReader } from './prisma-session-evidence-reader.js';

describe('PrismaSessionEvidenceReader Integration (PostgreSQL real, HU-093)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const fileStorage = new InMemoryFileStorage();
  const reader = new PrismaSessionEvidenceReader(uow, fileStorage);

  beforeEach(async () => {
    fileStorage.clear();
    await seedAuthorizationFast(prisma);
  });

  it('lists only PHOTO and SCREENSHOT evidences in upload order bounded by session limit', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const sameTime = new Date('2026-12-01T10:00:00.000Z');

    // Enlace y PDF no deben aparecer
    await prisma.evidence.create({
      data: {
        sessionId,
        kind: 'LINK',
        linkUrl: 'https://meet.example.test/1',
        description: 'Enlace',
        uploadedBy: 'user-1',
        createdAt: new Date('2026-12-01T09:00:00.000Z'),
      },
    });
    await prisma.evidence.create({
      data: {
        session: { connect: { id: sessionId } },
        kind: 'PDF',
        fileName: 'doc.pdf',
        description: 'PDF',
        uploadedBy: 'user-1',
        createdAt: new Date('2026-12-01T09:05:00.000Z'),
        storedFile: {
          create: {
            provider: 'in-memory',
            publicId: 'p-pdf',
            url: 'memory://p-pdf',
            mimeType: 'application/pdf',
            sizeBytes: 100,
            sha256: 'a'.repeat(64),
          },
        },
      },
    });

    // Creamos 31 imágenes para verificar el límite EVIDENCE_MAX_PER_SESSION (30) y desempate por id
    for (let index = 0; index <= EVIDENCE_MAX_PER_SESSION; index += 1) {
      const id = `ev-${String(index).padStart(2, '0')}`;
      await prisma.evidence.create({
        data: {
          id,
          session: { connect: { id: sessionId } },
          kind: index % 2 === 0 ? 'PHOTO' : 'SCREENSHOT',
          fileName: `${id}.jpg`,
          description: `Imagen ${id}`,
          uploadedBy: 'user-1',
          createdAt:
            index < 2
              ? sameTime
              : new Date(`2026-12-01T10:${String(index).padStart(2, '0')}:00.000Z`),
          storedFile: {
            create: {
              provider: 'in-memory',
              publicId: `pub-${id}`,
              url: `memory://pub-${id}`,
              mimeType: 'image/jpeg',
              sizeBytes: 512,
              sha256: 'b'.repeat(64),
            },
          },
        },
      });
    }

    const items = await uow.run(async () => await reader.listImages(sessionId));

    expect(items).toHaveLength(EVIDENCE_MAX_PER_SESSION);
    expect(items[0]?.id).toBe('ev-00');
    expect(items[1]?.id).toBe('ev-01');
    expect(items.every((item) => item.kind === 'PHOTO' || item.kind === 'SCREENSHOT')).toBe(true);
  }, 5_000);

  it('acquires FOR SHARE lock on the session row inside a transaction', async () => {
    const { sessionId } = await createSessionFixture(prisma);

    let releaseLock!: () => void;
    const lockGate = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    let lockAcquired!: () => void;
    const acquiredPromise = new Promise<void>((resolve) => {
      lockAcquired = resolve;
    });

    const readerTx = uow.run(async () => {
      await reader.listImages(sessionId);
      lockAcquired();
      await lockGate;
    });

    await acquiredPromise;

    await expect(
      prisma.$queryRaw`SELECT "id" FROM "sessions" WHERE "id" = ${sessionId} FOR UPDATE NOWAIT`,
    ).rejects.toThrow();

    releaseLock();
    await readerTx;
  }, 5_000);

  it('reads image bytes from storage and verifies sha256 against the database', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const bytes = Buffer.from('real-image-bytes');
    const stored = await fileStorage.upload({
      content: bytes,
      originalName: 'foto.jpg',
      mimeType: 'image/jpeg',
    });
    const ev = await prisma.evidence.create({
      data: {
        session: { connect: { id: sessionId } },
        kind: 'PHOTO',
        fileName: 'foto.jpg',
        description: 'Foto',
        uploadedBy: 'user-1',
        storedFile: {
          create: {
            provider: stored.provider,
            publicId: stored.publicId,
            url: stored.url,
            mimeType: stored.mimeType,
            sizeBytes: stored.sizeBytes,
            sha256: computeSha256(bytes),
          },
        },
      },
    });

    const result = await reader.readContent([
      { evidenceId: ev.id, mimeType: 'image/jpeg', sha256: stored.sha256 },
    ]);

    expect(result.missingIds).toEqual([]);
    expect(result.items).toEqual([{ evidenceId: ev.id, mimeType: 'image/jpeg', content: bytes }]);
  }, 5_000);
});
