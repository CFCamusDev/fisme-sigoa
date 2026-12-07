import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createInstrumentCriterionFixture,
  createInstrumentFixture,
} from '../../../../test/factories/instruments.js';
import { PrismaInstrumentCriterionRepository } from './prisma-instrument-criterion-repository.js';

describe('PrismaInstrumentCriterionRepository (PostgreSQL real, HU-055, T-055-26)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaInstrumentCriterionRepository(unitOfWork);

  it('applies upserts keeping the id of existing criteria', async () => {
    const instrument = await createInstrumentFixture(prisma);
    const first = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 1,
      description: 'Criterio inicial 1',
    });
    const second = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 2,
      description: 'Criterio inicial 2',
    });
    const newId = randomUUID();

    const result = await unitOfWork.run(() =>
      repository.applyChanges({
        instrumentId: instrument.id,
        deleteIds: [],
        upserts: [
          { id: second.id, order: 1, description: 'Criterio 2 movido al 1' },
          { id: first.id, order: 2, description: 'Criterio 1 movido al 2' },
          { id: newId, order: 3, description: 'Criterio nuevo 3' },
        ],
      }),
    );

    expect(
      result.map((item) => ({ id: item.id, order: item.order, description: item.description })),
    ).toEqual([
      { id: second.id, order: 1, description: 'Criterio 2 movido al 1' },
      { id: first.id, order: 2, description: 'Criterio 1 movido al 2' },
      { id: newId, order: 3, description: 'Criterio nuevo 3' },
    ]);
  });

  it('deletes only the removed criteria', async () => {
    const instrument = await createInstrumentFixture(prisma);
    const kept = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 1,
      description: 'Criterio conservado',
    });
    const removed = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 2,
      description: 'Criterio eliminado',
    });

    const result = await unitOfWork.run(() =>
      repository.applyChanges({
        instrumentId: instrument.id,
        deleteIds: [removed.id],
        upserts: [{ id: kept.id, order: 1, description: 'Criterio conservado actualizado' }],
      }),
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe(kept.id);
    expect(result[0]?.description).toBe('Criterio conservado actualizado');
  });

  it('lists criteria by order', async () => {
    const instrument = await createInstrumentFixture(prisma);
    await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 3,
      description: 'Tercero',
    });
    await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 1,
      description: 'Primero',
    });
    await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 2,
      description: 'Segundo',
    });

    const listed = await repository.listByInstrument(instrument.id);
    expect(listed.map((item) => item.order)).toEqual([1, 2, 3]);
    expect(listed.map((item) => item.description)).toEqual(['Primero', 'Segundo', 'Tercero']);
  });

  it('rejects a repeated order in the same instrument', async () => {
    const instrument = await createInstrumentFixture(prisma);
    await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 1,
      description: 'Criterio 1',
    });

    await expect(
      prisma.instrumentCriterion.create({
        data: {
          instrumentId: instrument.id,
          order: 1,
          description: 'Criterio duplicado en orden',
        },
      }),
    ).rejects.toThrow();
  });
});
