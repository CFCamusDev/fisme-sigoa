import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { createCatalogFixture } from '../../../../test/factories/catalog.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { PrismaMinutesCatalogReader } from './prisma-minutes-catalog-reader.js';

describe('PrismaMinutesCatalogReader Integration (PostgreSQL real, INC-2)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const reader = new PrismaMinutesCatalogReader(new PrismaUnitOfWork(prisma));

  it('lists the OE and AG of the approved catalog of the program', async () => {
    const { programId } = await createCatalogFixture(prisma, {
      programId: 'cat-a',
      objectiveCount: 2,
      attributeCount: 2,
    });
    // Otra versión en borrador del mismo programa no cuenta.
    await prisma.catalogVersion.create({
      data: {
        programId,
        number: 2,
        status: 'DRAFT',
        objectives: { create: [{ code: 'OEP9', statement: 'No vigente', order: 1 }] },
      },
    });

    const targets = await reader.listTargets(programId);

    expect(targets).toEqual([
      { kind: 'OE', code: 'OEP1', title: 'Enunciado del objetivo 1.' },
      { kind: 'OE', code: 'OEP2', title: 'Enunciado del objetivo 2.' },
      { kind: 'AG', code: 'AG-C01', title: 'Atributo 1' },
      { kind: 'AG', code: 'AG-C02', title: 'Atributo 2' },
    ]);
  }, 5_000);

  it('returns an empty list without an approved catalog and does not mix programs', async () => {
    const withoutCatalog = await createCatalogFixture(prisma, {
      programId: 'cat-b',
      withCurrentVersion: false,
    });
    await createCatalogFixture(prisma, {
      programId: 'cat-c',
      objectiveCount: 1,
      attributeCount: 1,
    });

    expect(await reader.listTargets(withoutCatalog.programId)).toEqual([]);
    expect(await reader.listTargets('missing')).toEqual([]);
    expect(await reader.listTargets('cat-c')).toHaveLength(2);
  }, 5_000);
});
