import { describe, expect, it } from 'vitest';
import { InMemoryAuditLogger } from '../../../../shared/audit/in-memory-audit-logger.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { InMemoryFileStorage } from '../../../../shared/storage/in-memory-file-storage.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { UploadSessionEvidenceUseCase } from '../../application/upload-session-evidence.js';
import { SessionEvidenceLimitReachedError } from '../../domain/errors/index.js';
import { FileStorageSessionEvidenceStorage } from '../storage/file-storage-session-evidence-storage.js';
import { PrismaSessionEvidenceRepository } from './prisma-session-evidence-repository.js';
import { PrismaSessionProcessExecutionReader } from './prisma-session-process-execution-reader.js';
import { PrismaSessionRepository } from './prisma-session-repository.js';

describe('UploadSessionEvidenceUseCase Integration (PostgreSQL real, concurrencia, HU-041)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);

  function jpeg(seed: number): Buffer {
    return Buffer.from([0xff, 0xd8, 0xff, 0xe0, seed]);
  }

  it('never exceeds the evidence limit under simultaneous uploads', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const fileStorage = new InMemoryFileStorage();
    const useCase = new UploadSessionEvidenceUseCase({
      sessionRepository: new PrismaSessionRepository(uow),
      processExecutionReader: new PrismaSessionProcessExecutionReader(uow),
      evidenceRepository: new PrismaSessionEvidenceRepository(uow),
      evidenceStorage: new FileStorageSessionEvidenceStorage(fileStorage),
      permissionChecker: { assertAllowed: async () => undefined },
      unitOfWork: uow,
      auditLogger: new InMemoryAuditLogger(),
      maxPerSession: 3,
    });

    const results = await Promise.allSettled(
      Array.from({ length: 6 }, (_, index) =>
        useCase.execute({
          actorId: 'user-1',
          sessionId,
          kind: 'PHOTO',
          description: `Foto ${index}`,
          fileName: `foto-${index}.jpg`,
          mimeType: 'image/jpeg',
          content: jpeg(index),
        }),
      ),
    );

    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    expect(fulfilled).toHaveLength(3);
    expect(rejected).toHaveLength(3);
    for (const failure of rejected) {
      expect(failure.reason).toBeInstanceOf(SessionEvidenceLimitReachedError);
    }
    expect(await prisma.evidence.count({ where: { sessionId } })).toBe(3);
    expect(await prisma.storedFile.count()).toBe(3);
    // Los archivos de las subidas rechazadas se descartan del almacenamiento.
    expect(fileStorage.size).toBe(3);
  }, 5000);
});
