import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { InMemoryFileStorage } from '../../../../shared/storage/in-memory-file-storage.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization.js';
import { createMinutesRow } from '../../../../test/factories/minutes.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { SubmitMinutesForReviewUseCase } from '../../application/submit-minutes-for-review.js';
import { MinutesStaleError } from '../../domain/errors/index.js';
import type { MinutesPermissionChecker } from '../../domain/ports/minutes-permission-checker.js';
import { PrismaMinutesCommitteeReader } from './prisma-minutes-committee-reader.js';
import { PrismaMinutesContributionRepository } from './prisma-minutes-contribution-repository.js';
import { PrismaMinutesEvidenceRepository } from './prisma-minutes-evidence-repository.js';
import { PrismaMinutesRepository } from './prisma-minutes-repository.js';
import { PrismaMinutesSourceReader } from './prisma-minutes-source-reader.js';
import { PrismaMinutesTemplateReader } from './prisma-minutes-template-reader.js';
import { PrismaSessionEvidenceReader } from './prisma-session-evidence-reader.js';

const ALLOW_ALL: MinutesPermissionChecker = {
  async assertAllowed() {
    // Permitido en pruebas de concurrencia de transición.
  },
};

describe('SubmitMinutesForReviewUseCase concurrency (PostgreSQL real, HU-093)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);
  const fileStorage = new InMemoryFileStorage();

  beforeEach(async () => {
    fileStorage.clear();
    await seedAuthorizationFast(prisma);
  });

  it('lets exactly one of several simultaneous submissions win and leaves no orphan links', async () => {
    const actor = await createAuthenticatedActor({
      prisma,
      jwtSecret: 'test-secret-at-least-32-chars-long-minutes-concurrency',
      roles: ['COMMITTEE_MEMBER'],
    });

    const useCase = new SubmitMinutesForReviewUseCase({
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

    for (let round = 0; round < 3; round += 1) {
      const { sessionId, processExecutionId } = await createSessionFixture(prisma, {
        startTime: `10:0${round}`,
      });
      const { programId } = await prisma.processExecution.findUniqueOrThrow({
        where: { id: processExecutionId },
        select: { programId: true },
      });
      await prisma.qualityCommittee.create({
        data: {
          programId,
          periodStart: new Date('2026-01-01T00:00:00.000Z'),
          periodEnd: new Date('2026-12-31T00:00:00.000Z'),
          createdBy: actor.user.id,
          members: {
            create: [
              {
                fullName: 'Dra. Ana Paredes',
                degree: 'Dra.',
                position: 'PRESIDENT',
                userId: actor.user.id,
                createdBy: actor.user.id,
              },
            ],
          },
        },
      });
      const evidence = await prisma.evidence.create({
        data: {
          session: { connect: { id: sessionId } },
          kind: 'PHOTO',
          fileName: `foto-${round}.jpg`,
          description: 'Foto de la sesión',
          uploadedBy: actor.user.id,
          storedFile: {
            create: {
              provider: 'in-memory',
              publicId: `session-evidences/conc-${round}`,
              url: `memory://session-evidences/conc-${round}`,
              mimeType: 'image/jpeg',
              sizeBytes: 1024,
              sha256: 'a'.repeat(64),
            },
          },
        },
      });
      const minutes = await createMinutesRow(prisma, { sessionId, programId });
      const row = await prisma.minutes.update({
        where: { id: minutes.id },
        data: {
          content: {
            schemaVersion: 1,
            general: {
              sessionDate: '2026-12-10',
              startTime: '10:00',
              modality: 'IN_PERSON',
              meetingUrl: null,
              recordingUrl: null,
              convenedBy: 'Dirección EPIS',
            },
            agenda: [{ number: 1, item: 'Revisión' }],
            attendees: [],
            results: [],
          },
        },
      });

      const results = await Promise.allSettled([
        useCase.execute({
          actorId: actor.user.id,
          minutesId: minutes.id,
          expectedUpdatedAt: row.updatedAt,
        }),
        useCase.execute({
          actorId: actor.user.id,
          minutesId: minutes.id,
          expectedUpdatedAt: row.updatedAt,
        }),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0]?.reason).toBeInstanceOf(MinutesStaleError);

      const links = await prisma.minutesEvidence.findMany({ where: { minutesId: minutes.id } });
      expect(links.map((l) => l.evidenceId)).toEqual([evidence.id]);
    }
  }, 5_000);
});
