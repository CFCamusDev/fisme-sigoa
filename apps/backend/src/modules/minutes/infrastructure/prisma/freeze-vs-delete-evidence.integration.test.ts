import { beforeEach, describe, expect, it } from 'vitest';
import { createSessionEvidenceFreezeChecker } from '../../../../session-evidence-freeze-adapter.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { InMemoryFileStorage } from '../../../../shared/storage/in-memory-file-storage.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization.js';
import { createMinutesRow } from '../../../../test/factories/minutes.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { DeleteSessionEvidenceUseCase } from '../../../sessions/application/delete-session-evidence.js';
import { SessionEvidenceFrozenError } from '../../../sessions/domain/errors/session-evidence-frozen-error.js';
import type { SessionPermissionChecker } from '../../../sessions/domain/ports/session-permission-checker.js';
import { PrismaSessionEvidenceRepository } from '../../../sessions/infrastructure/prisma/prisma-session-evidence-repository.js';
import { PrismaSessionProcessExecutionReader } from '../../../sessions/infrastructure/prisma/prisma-session-process-execution-reader.js';
import { PrismaSessionRepository } from '../../../sessions/infrastructure/prisma/prisma-session-repository.js';
import { FileStorageSessionEvidenceStorage } from '../../../sessions/infrastructure/storage/file-storage-session-evidence-storage.js';
import { SubmitMinutesForReviewUseCase } from '../../application/submit-minutes-for-review.js';
import type { MinutesPermissionChecker } from '../../domain/ports/minutes-permission-checker.js';
import { PrismaMinutesCommitteeReader } from './prisma-minutes-committee-reader.js';
import { PrismaMinutesContributionRepository } from './prisma-minutes-contribution-repository.js';
import { PrismaMinutesEvidenceRepository } from './prisma-minutes-evidence-repository.js';
import { PrismaMinutesRepository } from './prisma-minutes-repository.js';
import { PrismaMinutesSourceReader } from './prisma-minutes-source-reader.js';
import { PrismaMinutesTemplateReader } from './prisma-minutes-template-reader.js';
import { PrismaSessionEvidenceReader } from './prisma-session-evidence-reader.js';

const ALLOW_ALL: MinutesPermissionChecker & SessionPermissionChecker = {
  async assertAllowed() {
    // Permitido en pruebas de carrera entre módulos.
  },
};

describe('SubmitMinutesForReview vs DeleteSessionEvidence race (PostgreSQL real, HU-093, CA2)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);
  const fileStorage = new InMemoryFileStorage();

  beforeEach(async () => {
    fileStorage.clear();
    await seedAuthorizationFast(prisma);
  });

  it('never ends with a deleted evidence inside a frozen snapshot', async () => {
    const actor = await createAuthenticatedActor({
      prisma,
      jwtSecret: 'test-secret-at-least-32-chars-long-freeze-vs-delete',
      roles: ['COMMITTEE_MEMBER'],
    });

    const submitUseCase = new SubmitMinutesForReviewUseCase({
      minutesRepository: new PrismaMinutesRepository(uow),
      contributionRepository: new PrismaMinutesContributionRepository(uow),
      sourceReader: new PrismaMinutesSourceReader(uow),
      templateReader: new PrismaMinutesTemplateReader(uow),
      committeeReader: new PrismaMinutesCommitteeReader(uow),
      sessionEvidenceReader: new PrismaSessionEvidenceReader(uow, fileStorage),
      minutesEvidenceRepository: new PrismaMinutesEvidenceRepository(uow),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    const deleteUseCase = new DeleteSessionEvidenceUseCase({
      sessionRepository: new PrismaSessionRepository(uow),
      processExecutionReader: new PrismaSessionProcessExecutionReader(uow),
      evidenceRepository: new PrismaSessionEvidenceRepository(uow),
      freezeChecker: createSessionEvidenceFreezeChecker(uow),
      evidenceStorage: new FileStorageSessionEvidenceStorage(fileStorage),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    for (let round = 0; round < 5; round += 1) {
      const { sessionId, programId } = await createSessionFixture(prisma, {
        sessionDate: new Date('2026-12-10T00:00:00.000Z'),
      });
      await prisma.qualityCommittee.create({
        data: {
          programId,
          name: `Comité Carrera R${round}`,
          validFrom: new Date('2026-01-01T00:00:00.000Z'),
          validTo: new Date('2026-12-31T00:00:00.000Z'),
          createdBy: actor.user.id,
          members: {
            create: [
              {
                fullName: 'Dra. Ana Paredes',
                degree: 'Dra.',
                position: 'PRESIDENT',
                userId: actor.user.id,
              },
            ],
          },
        },
      });
      const stored = await fileStorage.upload({
        content: Buffer.from(`foto-${round}`),
        originalName: `foto-${round}.jpg`,
        mimeType: 'image/jpeg',
      });
      const evidence = await prisma.evidence.create({
        data: {
          sessionId,
          kind: 'PHOTO',
          fileName: `foto-${round}.jpg`,
          description: 'Foto de la sesión',
          uploadedBy: actor.user.id,
          storedFile: {
            create: {
              provider: stored.provider,
              publicId: stored.publicId,
              url: stored.url,
              mimeType: stored.mimeType,
              sizeBytes: stored.sizeBytes,
              sha256: stored.sha256,
            },
          },
        },
      });
      const minutes = await createMinutesRow(prisma, { sessionId, programId });
      const minutesRow = await prisma.minutes.findUniqueOrThrow({ where: { id: minutes.id } });

      const [submitResult, deleteResult] = await Promise.allSettled([
        submitUseCase.execute({
          actorId: actor.user.id,
          minutesId: minutes.id,
          expectedUpdatedAt: minutesRow.updatedAt,
        }),
        deleteUseCase.execute({
          actorId: actor.user.id,
          evidenceId: evidence.id,
        }),
      ]);

      expect(submitResult.status).toBe('fulfilled');

      const reloadedMinutes = await new PrismaMinutesRepository(uow).findById(minutes.id);
      const evidenceCountInDb = await prisma.evidence.count({ where: { id: evidence.id } });
      const linksCount = await prisma.minutesEvidence.count({ where: { minutesId: minutes.id } });
      const frozenIds = (reloadedMinutes?.reviewSnapshot?.evidences ?? []).map(
        (item) => item.evidenceId,
      );

      if (deleteResult.status === 'fulfilled') {
        expect(evidenceCountInDb).toBe(0);
        expect(frozenIds).toEqual([]);
        expect(linksCount).toBe(0);
      } else {
        expect(deleteResult.reason).toBeInstanceOf(SessionEvidenceFrozenError);
        expect(evidenceCountInDb).toBe(1);
        expect(frozenIds).toEqual([evidence.id]);
        expect(linksCount).toBe(1);
      }
    }
  }, 5_000);
});
