import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../../app.js';
import { setupAppRoutes } from '../../../../routes.js';
import { InMemoryEmailSender } from '../../../../shared/email/in-memory-email-sender.js';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { InMemoryFileStorage } from '../../../../shared/storage/in-memory-file-storage.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization.js';
import { createMinutesRow } from '../../../../test/factories/minutes.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { createAuthenticatedActor } from '../../../../test/http/authenticated-actor.js';
import { createTestEnv } from '../../../../test/test-env.js';
import { PrismaMinutesRepository } from './prisma-minutes-repository.js';

describe('SubmitMinutesForReview vs DeleteSessionEvidence race (PostgreSQL real, HU-093, CA2)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const env = createTestEnv({
    AUTH_JWT_SECRET: 'test-secret-at-least-32-chars-long-freeze-vs-delete',
  });
  const fileStorage = new InMemoryFileStorage();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  const app = createApp({
    env,
    setupRoutes: (instance) => {
      setupAppRoutes(instance, {
        unitOfWork: uow,
        auditLogger: auditServices.auditLogger,
        dbProvider: uow,
        env,
        emailSender: new InMemoryEmailSender(),
        fileStorage,
      });
    },
  });

  beforeEach(async () => {
    fileStorage.clear();
    await seedAuthorizationFast(prisma);
  });

  it('never ends with a deleted evidence inside a frozen snapshot', async () => {
    const actor = await createAuthenticatedActor({
      prisma,
      jwtSecret: env.AUTH_JWT_SECRET,
      roles: ['COMMITTEE_MEMBER'],
    });

    for (let round = 0; round < 5; round += 1) {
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
      const stored = await fileStorage.upload({
        content: Buffer.from(`foto-${round}`),
        originalName: `foto-${round}.jpg`,
        mimeType: 'image/jpeg',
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
      const minutesRow = await prisma.minutes.update({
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

      const [submitRes, deleteRes] = await Promise.all([
        request(app)
          .post(`/minutes/${minutes.id}/review`)
          .set('Authorization', `Bearer ${actor.token}`)
          .send({ expectedUpdatedAt: minutesRow.updatedAt.toISOString() }),
        request(app)
          .delete(`/evidences/${evidence.id}`)
          .set('Authorization', `Bearer ${actor.token}`),
      ]);

      expect(submitRes.status).toBe(200);

      const reloadedMinutes = await new PrismaMinutesRepository(uow).findById(minutes.id);
      const evidenceCountInDb = await prisma.evidence.count({ where: { id: evidence.id } });
      const linksCount = await prisma.minutesEvidence.count({ where: { minutesId: minutes.id } });
      const frozenIds = (reloadedMinutes?.reviewSnapshot?.evidences ?? []).map(
        (item) => item.evidenceId,
      );

      if (deleteRes.status === 204) {
        expect(evidenceCountInDb).toBe(0);
        expect(frozenIds).toEqual([]);
        expect(linksCount).toBe(0);
      } else {
        expect(deleteRes.status).toBe(409);
        expect(deleteRes.body.error?.message).toBe(
          'La evidencia forma parte de un acta en revisión o firmada',
        );
        expect(evidenceCountInDb).toBe(1);
        expect(frozenIds).toEqual([evidence.id]);
        expect(linksCount).toBe(1);
      }
    }
  }, 5_000);
});
