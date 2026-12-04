import { describe, expect, it } from 'vitest';
import { InMemoryAuditLogger } from '../../../../shared/audit/in-memory-audit-logger.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { InMemoryFileStorage } from '../../../../shared/storage/in-memory-file-storage.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { DeleteSessionEvidenceUseCase } from '../../application/delete-session-evidence.js';
import { UploadSessionEvidenceUseCase } from '../../application/upload-session-evidence.js';
import { SessionEvidenceNotFoundError } from '../../domain/errors/index.js';
import { FileStorageSessionEvidenceStorage } from '../storage/file-storage-session-evidence-storage.js';
import { PrismaSessionEvidenceRepository } from './prisma-session-evidence-repository.js';
import { PrismaSessionProcessExecutionReader } from './prisma-session-process-execution-reader.js';
import { PrismaSessionRepository } from './prisma-session-repository.js';

describe('DeleteSessionEvidenceUseCase Integration (PostgreSQL real, concurrencia, HU-041)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);

  function build() {
    const fileStorage = new InMemoryFileStorage();
    const evidenceStorage = new FileStorageSessionEvidenceStorage(fileStorage);
    const auditLogger = new InMemoryAuditLogger();
    const common = {
      sessionRepository: new PrismaSessionRepository(uow),
      processExecutionReader: new PrismaSessionProcessExecutionReader(uow),
      evidenceRepository: new PrismaSessionEvidenceRepository(uow),
      freezeChecker: {
        findFrozenIds: async () => new Set<string>(),
        releaseVoidedLinks: async () => undefined,
      },
      evidenceStorage,
      permissionChecker: { assertAllowed: async () => undefined },
      unitOfWork: uow,
      auditLogger,
    };
    return {
      fileStorage,
      auditLogger,
      upload: new UploadSessionEvidenceUseCase(common),
      remove: new DeleteSessionEvidenceUseCase(common),
    };
  }

  it('lets only one of five simultaneous deletions win, round after round', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const { upload, remove, fileStorage, auditLogger } = build();

    for (let round = 0; round < 8; round += 1) {
      const created = await upload.execute({
        actorId: 'user-1',
        sessionId,
        kind: 'PHOTO',
        description: `Foto ${round}`,
        fileName: 'foto.jpg',
        mimeType: 'image/jpeg',
        content: Buffer.from([0xff, 0xd8, 0xff, 0xe0, round]),
      });

      const results = await Promise.allSettled(
        Array.from({ length: 5 }, () =>
          remove.execute({ actorId: 'user-1', evidenceId: created.id }),
        ),
      );

      const rejected = results.filter(
        (result): result is PromiseRejectedResult => result.status === 'rejected',
      );
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(rejected).toHaveLength(4);
      for (const failure of rejected) {
        expect(failure.reason).toBeInstanceOf(SessionEvidenceNotFoundError);
      }
    }

    expect(await prisma.evidence.count()).toBe(0);
    expect(await prisma.storedFile.count()).toBe(0);
    expect(fileStorage.size).toBe(0);
    const voids = auditLogger.events.filter((event) => event.action === 'VOID');
    expect(voids).toHaveLength(8);
  }, 15000);
});
