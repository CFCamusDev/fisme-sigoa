import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createCatalogFixture } from '../../../../test/factories/catalog.js';
import {
  createInstrumentCriterionFixture,
  createInstrumentFixture,
} from '../../../../test/factories/instruments.js';
import { IndicatorAlreadyMappedError } from '../../domain/errors/indicator-errors.js';
import { PrismaIndicatorCriterionRepository } from './prisma-indicator-criterion-repository.js';
import { PrismaIndicatorRepository } from './prisma-indicator-repository.js';
import { PrismaInstrumentCriterionRepository } from './prisma-instrument-criterion-repository.js';

describe('PrismaIndicatorCriterionRepository (PostgreSQL real, HU-056, T-056-15)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const indicatorRepo = new PrismaIndicatorRepository(unitOfWork);
  const criterionRepo = new PrismaInstrumentCriterionRepository(unitOfWork);
  const linkRepo = new PrismaIndicatorCriterionRepository(unitOfWork);

  async function setupInstrumentWithIndicators(programId: string, criterionCount = 3) {
    const instrument = await createInstrumentFixture(prisma);
    const catalog = await createCatalogFixture(prisma, { programId });
    const attr = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: catalog.currentVersionId! },
      orderBy: { order: 'asc' },
      select: { id: true },
    });

    const criteria = [];
    for (let i = 1; i <= criterionCount; i++) {
      criteria.push(
        await createInstrumentCriterionFixture(prisma, {
          instrumentId: instrument.id,
          order: i,
          description: `Criterio ${i}`,
        }),
      );
    }

    const ind1 = randomUUID();
    const ind2 = randomUUID();
    await unitOfWork.run(() =>
      indicatorRepo.applyChanges({
        instrumentId: instrument.id,
        deleteIds: [],
        upserts: [
          { id: ind1, code: 'ID01', attributeId: attr.id, calculationMode: 'SUM' },
          { id: ind2, code: 'ID02', attributeId: attr.id, calculationMode: 'SUM' },
        ],
      }),
    );

    return { instrument, criteria, ind1, ind2 };
  }

  it('replaces indicator links idempotently and lists by instrument', async () => {
    const { instrument, criteria, ind1, ind2 } = await setupInstrumentWithIndicators('ic-prog-1');

    const initialLinks = [
      { indicatorId: ind1, criterionId: criteria[0]!.id },
      { indicatorId: ind1, criterionId: criteria[1]!.id },
      { indicatorId: ind2, criterionId: criteria[2]!.id },
    ];

    await unitOfWork.run(() =>
      linkRepo.replaceForIndicators({
        indicatorIds: [ind1, ind2],
        links: initialLinks,
      }),
    );

    // Repetir el mismo reemplazo es idempotente
    const repeated = await unitOfWork.run(() =>
      linkRepo.replaceForIndicators({
        indicatorIds: [ind1, ind2],
        links: initialLinks,
      }),
    );
    expect(repeated).toEqual(initialLinks);

    // Reemplazo parcial de un indicador
    await unitOfWork.run(() =>
      linkRepo.replaceForIndicators({
        indicatorIds: [ind1],
        links: [{ indicatorId: ind1, criterionId: criteria[0]!.id }],
      }),
    );

    const listed = await linkRepo.listByInstrument(instrument.id);
    expect(listed).toEqual([
      { indicatorId: ind1, criterionId: criteria[0]!.id },
      { indicatorId: ind2, criterionId: criteria[2]!.id },
    ]);
  }, 5_000);

  it('rejects linking the same criterion to two different indicators with IndicatorAlreadyMappedError', async () => {
    const { criteria, ind1, ind2 } = await setupInstrumentWithIndicators('ic-prog-dup', 2);

    await unitOfWork.run(() =>
      linkRepo.replaceForIndicators({
        indicatorIds: [ind1],
        links: [{ indicatorId: ind1, criterionId: criteria[0]!.id }],
      }),
    );

    await expect(
      unitOfWork.run(() =>
        linkRepo.replaceForIndicators({
          indicatorIds: [ind2],
          links: [{ indicatorId: ind2, criterionId: criteria[0]!.id }],
        }),
      ),
    ).rejects.toBeInstanceOf(IndicatorAlreadyMappedError);
  }, 5_000);

  it('deletes the link in cascade when a criterion is removed without breaking the indicator (D10)', async () => {
    const { instrument, criteria, ind1, ind2 } = await setupInstrumentWithIndicators(
      'ic-prog-cascade',
      2,
    );

    await unitOfWork.run(() =>
      linkRepo.replaceForIndicators({
        indicatorIds: [ind1, ind2],
        links: [
          { indicatorId: ind1, criterionId: criteria[0]!.id },
          { indicatorId: ind2, criterionId: criteria[1]!.id },
        ],
      }),
    );

    // Simula el borrado de criterios de HU-055 (SaveInstrumentCriteria)
    await unitOfWork.run(() =>
      criterionRepo.applyChanges({
        instrumentId: instrument.id,
        deleteIds: [criteria[1]!.id],
        upserts: [{ id: criteria[0]!.id, order: 1, description: criteria[0]!.description }],
      }),
    );

    const remainingLinks = await linkRepo.listByInstrument(instrument.id);
    expect(remainingLinks).toEqual([{ indicatorId: ind1, criterionId: criteria[0]!.id }]);

    const remainingIndicators = await indicatorRepo.listByInstrument(instrument.id);
    expect(remainingIndicators.map((item) => item.id)).toEqual([ind1, ind2]);
  }, 5_000);

  it('lets exactly one of two concurrent writers map the same criterion', async () => {
    const { criteria, ind1, ind2 } = await setupInstrumentWithIndicators('ic-prog-conc', 5);

    for (let round = 0; round < 5; round++) {
      const criterionId = criteria[round]!.id;
      const [first, second] = await Promise.allSettled([
        unitOfWork.run(() =>
          linkRepo.replaceForIndicators({
            indicatorIds: [ind1],
            links: [{ indicatorId: ind1, criterionId }],
          }),
        ),
        unitOfWork.run(() =>
          linkRepo.replaceForIndicators({
            indicatorIds: [ind2],
            links: [{ indicatorId: ind2, criterionId }],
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

      // Limpia para la siguiente ronda sobre un criterio distinto
      const linksCount = await prisma.indicatorCriterion.count({
        where: { criterionId },
      });
      expect(linksCount).toBe(1);
    }
  }, 5_000);
});
