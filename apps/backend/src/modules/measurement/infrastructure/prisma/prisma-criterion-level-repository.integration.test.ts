import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import {
  createCriterionLevelFixture,
  createInstrumentCriterionFixture,
  createInstrumentFixture,
} from '../../../../test/factories/instruments.js';
import { PrismaCriterionLevelRepository } from './prisma-criterion-level-repository.js';

describe('PrismaCriterionLevelRepository (PostgreSQL real, HU-055, T-055-27)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaCriterionLevelRepository(unitOfWork);

  it('replaces the levels of the given criteria', async () => {
    const instrument = await createInstrumentFixture(prisma);
    const criterion1 = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 1,
    });
    const criterion2 = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 2,
    });

    await createCriterionLevelFixture(prisma, {
      criterionId: criterion1.id,
      order: 1,
      label: 'Antiguo',
      score: 1,
    });
    const preservedOther = await createCriterionLevelFixture(prisma, {
      criterionId: criterion2.id,
      order: 1,
      label: 'De otro criterio',
      score: 3,
    });

    const newLevel1Id = randomUUID();
    const newLevel2Id = randomUUID();

    const replaced = await unitOfWork.run(() =>
      repository.replaceForCriteria({
        criterionIds: [criterion1.id],
        levels: [
          {
            id: newLevel1Id,
            criterionId: criterion1.id,
            order: 1,
            label: 'Excelente',
            descriptor: 'Cumple todo',
            score: 4,
          },
          {
            id: newLevel2Id,
            criterionId: criterion1.id,
            order: 2,
            label: 'Regular',
            descriptor: 'Cumple parcialmente',
            score: 2,
          },
        ],
      }),
    );

    expect(
      replaced.map((level) => ({ id: level.id, label: level.label, score: level.score })),
    ).toEqual([
      { id: newLevel1Id, label: 'Excelente', score: 4 },
      { id: newLevel2Id, label: 'Regular', score: 2 },
    ]);

    const otherLevels = await prisma.criterionLevel.findMany({
      where: { criterionId: criterion2.id },
    });
    expect(otherLevels).toHaveLength(1);
    expect(otherLevels[0]?.id).toBe(preservedOther.id);
  });

  it('lists levels by criterion and order', async () => {
    const instrument = await createInstrumentFixture(prisma);
    const criterion2 = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 2,
    });
    const criterion1 = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 1,
    });

    await createCriterionLevelFixture(prisma, {
      criterionId: criterion2.id,
      order: 1,
      label: 'C2-L1',
      score: 4,
    });
    await createCriterionLevelFixture(prisma, {
      criterionId: criterion1.id,
      order: 2,
      label: 'C1-L2',
      score: 2,
    });
    await createCriterionLevelFixture(prisma, {
      criterionId: criterion1.id,
      order: 1,
      label: 'C1-L1',
      score: 4,
    });

    const listed = await repository.listByInstrument(instrument.id);
    expect(listed.map((level) => level.label)).toEqual(['C1-L1', 'C1-L2', 'C2-L1']);
  });

  it('deletes the levels with their criterion', async () => {
    const instrument = await createInstrumentFixture(prisma);
    const criterion = await createInstrumentCriterionFixture(prisma, {
      instrumentId: instrument.id,
      order: 1,
    });
    await createCriterionLevelFixture(prisma, {
      criterionId: criterion.id,
      order: 1,
      label: 'Excelente',
      score: 4,
    });

    await prisma.instrumentCriterion.delete({ where: { id: criterion.id } });

    const remaining = await prisma.criterionLevel.count({
      where: { criterionId: criterion.id },
    });
    expect(remaining).toBe(0);
  });

  it('rejects a score outside 0 to 100', async () => {
    const criterion = await createInstrumentCriterionFixture(prisma);

    await expect(
      prisma.criterionLevel.create({
        data: {
          criterionId: criterion.id,
          order: 1,
          label: 'Negativo',
          descriptor: 'Inválido',
          score: -1,
        },
      }),
    ).rejects.toThrow();

    await expect(
      prisma.criterionLevel.create({
        data: {
          criterionId: criterion.id,
          order: 2,
          label: 'Excesivo',
          descriptor: 'Inválido',
          score: 101,
        },
      }),
    ).rejects.toThrow();
  });

  it('rejects a repeated label in a criterion', async () => {
    const criterion = await createInstrumentCriterionFixture(prisma);
    await createCriterionLevelFixture(prisma, {
      criterionId: criterion.id,
      order: 1,
      label: 'Excelente',
      score: 4,
    });

    await expect(
      prisma.criterionLevel.create({
        data: {
          criterionId: criterion.id,
          order: 2,
          label: 'Excelente',
          descriptor: 'Etiqueta repetida',
          score: 3,
        },
      }),
    ).rejects.toThrow();
  });
});
