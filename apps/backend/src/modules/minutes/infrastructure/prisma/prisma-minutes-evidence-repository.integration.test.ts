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
        sessionId,
        kind: 'PHOTO',
        fileName: 'foto1.jpg',
        description: 'Foto 1',
        uploadedBy: 'user-1',
      },
    });
    const ev2 = await prisma.evidence.create({
      data: {
        sessionId,
        kind: 'SCREENSHOT',
        fileName: 'captura.png',
        description: 'Captura 2',
        uploadedBy: 'user-1',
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
  }, 5_000);
});
