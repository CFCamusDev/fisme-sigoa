import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createCatalogFixture } from '../../../../test/factories/catalog.js';
import { createInstrumentFixture } from '../../../../test/factories/instruments.js';
import { IndicatorAlreadyMappedError } from '../../domain/errors/indicator-errors.js';
import { PrismaIndicatorRepository } from './prisma-indicator-repository.js';

describe('PrismaIndicatorRepository (PostgreSQL real, HU-056, T-056-14)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaIndicatorRepository(unitOfWork);

  async function createAttributeId(programId: string): Promise<string> {
    const catalog = await createCatalogFixture(prisma, { programId });
    const attr = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: catalog.currentVersionId! },
      orderBy: { order: 'asc' },
      select: { id: true },
    });
    return attr.id;
  }

  it('creates and lists indicators ordered by code', async () => {
    const instrument = await createInstrumentFixture(prisma);
    const attributeId = await createAttributeId('ind-prog-list');

    await unitOfWork.run(() =>
      repository.applyChanges({
        instrumentId: instrument.id,
        deleteIds: [],
        upserts: [
          { id: randomUUID(), code: 'ID02', attributeId, calculationMode: 'SUM' },
          { id: randomUUID(), code: 'ID01', attributeId, calculationMode: 'SUM' },
        ],
      }),
    );

    const listed = await repository.listByInstrument(instrument.id);
    expect(listed.map((item) => item.code)).toEqual(['ID01', 'ID02']);
    expect(listed.every((item) => item.attributeId === attributeId)).toBe(true);
  }, 5_000);

  it('applies upserts and deletes while preserving ids of existing codes', async () => {
    const instrument = await createInstrumentFixture(prisma);
    const attributeId = await createAttributeId('ind-prog-upsert');
    const id1 = randomUUID();
    const id2 = randomUUID();
    const id3 = randomUUID();

    await unitOfWork.run(() =>
      repository.applyChanges({
        instrumentId: instrument.id,
        deleteIds: [],
        upserts: [
          { id: id1, code: 'ID01', attributeId, calculationMode: 'SUM' },
          { id: id2, code: 'ID02', attributeId, calculationMode: 'SUM' },
        ],
      }),
    );

    const updated = await unitOfWork.run(() =>
      repository.applyChanges({
        instrumentId: instrument.id,
        deleteIds: [id2],
        upserts: [
          { id: id1, code: 'ID01', attributeId, calculationMode: 'AVERAGE' },
          { id: id3, code: 'ID03', attributeId, calculationMode: 'AVERAGE' },
        ],
      }),
    );

    expect(
      updated.map((item) => ({
        id: item.id,
        code: item.code,
        calculationMode: item.calculationMode,
      })),
    ).toEqual([
      { id: id1, code: 'ID01', calculationMode: 'AVERAGE' },
      { id: id3, code: 'ID03', calculationMode: 'AVERAGE' },
    ]);
  }, 5_000);

  it('translates unique (instrumentId, code) violation to IndicatorAlreadyMappedError', async () => {
    const instrument = await createInstrumentFixture(prisma);
    const attributeId = await createAttributeId('ind-prog-dup');

    await unitOfWork.run(() =>
      repository.applyChanges({
        instrumentId: instrument.id,
        deleteIds: [],
        upserts: [{ id: randomUUID(), code: 'ID01', attributeId, calculationMode: 'SUM' }],
      }),
    );

    await expect(
      unitOfWork.run(() =>
        repository.applyChanges({
          instrumentId: instrument.id,
          deleteIds: [],
          upserts: [{ id: randomUUID(), code: 'ID01', attributeId, calculationMode: 'SUM' }],
        }),
      ),
    ).rejects.toBeInstanceOf(IndicatorAlreadyMappedError);
  }, 5_000);

  it('enforces the CHECK constraint on indicator code format', async () => {
    const instrument = await createInstrumentFixture(prisma);
    const attributeId = await createAttributeId('ind-prog-check');

    await expect(
      prisma.indicator.create({
        data: {
          instrumentId: instrument.id,
          attributeId,
          code: 'BAD1',
          calculationMode: 'SUM',
        },
      }),
    ).rejects.toThrow();
  }, 5_000);

  it('lets exactly one of two concurrent writers create the same indicator code', async () => {
    const instrument = await createInstrumentFixture(prisma);
    const attributeId = await createAttributeId('ind-prog-conc');

    for (let round = 1; round <= 5; round++) {
      const code = `ID0${round}`;
      const [first, second] = await Promise.allSettled([
        unitOfWork.run(() =>
          repository.applyChanges({
            instrumentId: instrument.id,
            deleteIds: [],
            upserts: [{ id: randomUUID(), code, attributeId, calculationMode: 'SUM' }],
          }),
        ),
        unitOfWork.run(() =>
          repository.applyChanges({
            instrumentId: instrument.id,
            deleteIds: [],
            upserts: [{ id: randomUUID(), code, attributeId, calculationMode: 'SUM' }],
          }),
        ),
      ]);

      const fulfilled = [first, second].filter((result) => result.status === 'fulfilled');
      const rejected = [first, second].filter(
        (result): result is PromiseRejectedResult => result.status === 'rejected',
      );

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect(rejected[0]?.reason).toBeInstanceOf(IndicatorAlreadyMappedError);
    }

    const finalIndicators = await repository.listByInstrument(instrument.id);
    expect(finalIndicators.map((item) => item.code)).toEqual([
      'ID01',
      'ID02',
      'ID03',
      'ID04',
      'ID05',
    ]);
  }, 5_000);
});
