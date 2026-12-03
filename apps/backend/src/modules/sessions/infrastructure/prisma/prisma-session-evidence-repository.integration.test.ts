import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { SessionEvidence } from '../../domain/entities/session-evidence.js';
import { PrismaSessionEvidenceRepository } from './prisma-session-evidence-repository.js';

describe('PrismaSessionEvidenceRepository Integration (PostgreSQL real, T-041-13)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const repository = new PrismaSessionEvidenceRepository(new PrismaUnitOfWork(prisma));

  async function createSession(id: string): Promise<void> {
    await prisma.session.create({
      data: {
        id,
        stakeholderType: 'EMPLOYER',
        sessionDate: new Date('2026-12-10T00:00:00.000Z'),
        startTime: `10:${id.slice(-1).padStart(2, '0')}`,
        modality: 'IN_PERSON',
        createdBy: 'user-1',
      },
    });
  }

  function buildEvidence(id: string, sessionId: string, createdAt: string): SessionEvidence {
    return SessionEvidence.create({
      id,
      sessionId,
      kind: 'PHOTO',
      file: {
        provider: 'memory',
        publicId: `session-evidences/${id}`,
        url: `https://files.example.test/${id}.jpg`,
        mimeType: 'image/jpeg',
        sizeBytes: 2048,
        sha256: 'b'.repeat(64),
      },
      fileName: `${id}.jpg`,
      description: `Foto ${id}`,
      uploadedBy: 'user-1',
      createdAt: new Date(createdAt),
    });
  }

  it('saves an evidence with its stored file and reads it back', async () => {
    await createSession('sess-1');
    await repository.save(buildEvidence('ev-1', 'sess-1', '2026-12-10T10:00:00.000Z'));

    const found = await repository.findById('ev-1');

    expect(found).not.toBeNull();
    expect(found?.sessionId).toBe('sess-1');
    expect(found?.file).toMatchObject({
      publicId: 'session-evidences/ev-1',
      sizeBytes: 2048,
      sha256: 'b'.repeat(64),
    });
    expect(await prisma.storedFile.count()).toBe(1);
  });

  it('saves a link evidence without a stored file, reads it back and deletes it', async () => {
    await createSession('sess-1');
    await repository.save(
      SessionEvidence.createLink({
        id: 'ev-link',
        sessionId: 'sess-1',
        url: 'https://meet.example.test/grabacion',
        description: 'Grabación',
        uploadedBy: 'user-1',
        createdAt: new Date('2026-12-10T10:00:00.000Z'),
      }),
    );

    const found = await repository.findById('ev-link');

    expect(found?.kind).toBe('LINK');
    expect(found?.file).toBeNull();
    expect(found?.url).toBe('https://meet.example.test/grabacion');
    expect(await prisma.storedFile.count()).toBe(0);
    expect(await repository.deleteById('ev-link')).toBe(true);
    expect(await repository.findById('ev-link')).toBeNull();
  });

  it('rejects a row that is both a file and a link (check constraint)', async () => {
    await createSession('sess-1');

    await expect(
      prisma.evidence.create({
        data: {
          session: { connect: { id: 'sess-1' } },
          kind: 'LINK',
          description: 'Sin enlace',
          uploadedBy: 'user-1',
        },
      }),
    ).rejects.toThrow();
  });

  it('returns null for an unknown evidence', async () => {
    expect(await repository.findById('missing')).toBeNull();
  });

  it('lists the evidences of a session from oldest to newest and counts them', async () => {
    await createSession('sess-1');
    await createSession('sess-2');
    await repository.save(buildEvidence('ev-b', 'sess-1', '2026-12-10T11:00:00.000Z'));
    await repository.save(buildEvidence('ev-a', 'sess-1', '2026-12-10T10:00:00.000Z'));
    await repository.save(buildEvidence('ev-c', 'sess-2', '2026-12-10T09:00:00.000Z'));

    const items = await repository.listBySession('sess-1');

    expect(items.map((item) => item.id)).toEqual(['ev-a', 'ev-b']);
    expect(await repository.countBySession('sess-1')).toBe(2);
    expect(await repository.countBySession('sess-3')).toBe(0);
    expect(await repository.listBySession('sess-3')).toEqual([]);
  });

  it('deletes an evidence and its stored file, and reports false when it no longer exists', async () => {
    await createSession('sess-1');
    await repository.save(buildEvidence('ev-1', 'sess-1', '2026-12-10T10:00:00.000Z'));

    expect(await repository.deleteById('ev-1')).toBe(true);
    expect(await repository.deleteById('ev-1')).toBe(false);
    expect(await repository.findById('ev-1')).toBeNull();
    expect(await prisma.storedFile.count()).toBe(0);
  });

  it('rejects an evidence for a session that does not exist', async () => {
    await expect(
      repository.save(buildEvidence('ev-1', 'missing-session', '2026-12-10T10:00:00.000Z')),
    ).rejects.toThrow();
  });
});
