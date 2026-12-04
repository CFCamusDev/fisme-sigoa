import { beforeEach, describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization.js';
import { createMinutesRow } from '../../../../test/factories/minutes.js';
import { createSessionFixture } from '../../../../test/factories/sessions.js';
import { PrismaMinutesEvidenceRepository } from './prisma-minutes-evidence-repository.js';

describe('PrismaMinutesEvidenceRepository (PostgreSQL real, HU-093, CA1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const repository = new PrismaMinutesEvidenceRepository(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('links the frozen evidences to the minutes and releases them by minutesId', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const minutes = await createMinutesRow(prisma, { sessionId });

    const ev1 = await prisma.evidence.create({
      data: {
        session: { connect: { id: sessionId } },
        kind: 'PHOTO',
        fileName: 'foto1.jpg',
        description: 'Foto 1',
        uploadedBy: 'user-1',
        storedFile: {
          create: {
            provider: 'in-memory',
            publicId: 'repo-ev-1',
            url: 'memory://repo-ev-1',
            mimeType: 'image/jpeg',
            sizeBytes: 100,
            sha256: 'a'.repeat(64),
          },
        },
      },
    });
    const ev2 = await prisma.evidence.create({
      data: {
        session: { connect: { id: sessionId } },
        kind: 'SCREENSHOT',
        fileName: 'captura.png',
        description: 'Captura 2',
        uploadedBy: 'user-1',
        storedFile: {
          create: {
            provider: 'in-memory',
            publicId: 'repo-ev-2',
            url: 'memory://repo-ev-2',
            mimeType: 'image/png',
            sizeBytes: 200,
            sha256: 'b'.repeat(64),
          },
        },
      },
    });

    await repository.insertMany([
      { id: 'link-1', minutesId: minutes.id, evidenceId: ev1.id, order: 1 },
      { id: 'link-2', minutesId: minutes.id, evidenceId: ev2.id, order: 2 },
    ]);

    const rows = await prisma.minutesEvidence.findMany({
      where: { minutesId: minutes.id },
      orderBy: { order: 'asc' },
    });
    expect(rows.map((r) => ({ evidenceId: r.evidenceId, order: r.order }))).toEqual([
      { evidenceId: ev1.id, order: 1 },
      { evidenceId: ev2.id, order: 2 },
    ]);

    await repository.deleteByMinutesId(minutes.id);
    expect(await prisma.minutesEvidence.count({ where: { minutesId: minutes.id } })).toBe(0);
    // Idempotente cuando no hay vínculos
    await expect(repository.deleteByMinutesId(minutes.id)).resolves.toBeUndefined();
  }, 5_000);

  it('enforces unique (minutesId, evidenceId), unique (minutesId, order) and Restrict on evidence delete', async () => {
    const { sessionId } = await createSessionFixture(prisma);
    const minutes = await createMinutesRow(prisma, { sessionId });
    const ev1 = await prisma.evidence.create({
      data: {
        session: { connect: { id: sessionId } },
        kind: 'PHOTO',
        fileName: 'foto1.jpg',
        description: 'Foto 1',
        uploadedBy: 'user-1',
        storedFile: {
          create: {
            provider: 'in-memory',
            publicId: 'repo-ev-3',
            url: 'memory://repo-ev-3',
            mimeType: 'image/jpeg',
            sizeBytes: 100,
            sha256: 'c'.repeat(64),
          },
        },
      },
    });
    const ev2 = await prisma.evidence.create({
      data: {
        session: { connect: { id: sessionId } },
        kind: 'PHOTO',
        fileName: 'foto2.jpg',
        description: 'Foto 2',
        uploadedBy: 'user-1',
        storedFile: {
          create: {
            provider: 'in-memory',
            publicId: 'repo-ev-4',
            url: 'memory://repo-ev-4',
            mimeType: 'image/jpeg',
            sizeBytes: 100,
            sha256: 'd'.repeat(64),
          },
        },
      },
    });

    await repository.insertMany([
      { id: 'l-1', minutesId: minutes.id, evidenceId: ev1.id, order: 1 },
    ]);

    // Mismo (minutesId, evidenceId)
    await expect(
      repository.insertMany([
        { id: 'l-dup-ev', minutesId: minutes.id, evidenceId: ev1.id, order: 2 },
      ]),
    ).rejects.toThrow();

    // Mismo (minutesId, order)
    await expect(
      repository.insertMany([
        { id: 'l-dup-ord', minutesId: minutes.id, evidenceId: ev2.id, order: 1 },
      ]),
    ).rejects.toThrow();

    // Restrict impide borrar la evidencia mientras esté vinculada
    await expect(prisma.evidence.delete({ where: { id: ev1.id } })).rejects.toThrow();
  }, 5_000);
});
