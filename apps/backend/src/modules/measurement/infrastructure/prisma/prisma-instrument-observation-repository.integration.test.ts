import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import { createInstrumentFixture } from '../../../../test/factories/instruments.js';
import { PrismaInstrumentObservationRepository } from './prisma-instrument-observation-repository.js';

describe('PrismaInstrumentObservationRepository (PostgreSQL real, HU-057, INC-1)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaInstrumentObservationRepository(unitOfWork);

  it('creates observations and returns the latest one for the instrument', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Rúbrica observada',
      status: 'PENDING_APPROVAL',
    });

    expect(await repository.findLatest(instrument.id)).toBeNull();

    const first = await repository.create({
      instrumentId: instrument.id,
      comment: 'Primera observación',
      observedBy: 'chair-1',
    });
    const latest = await repository.create({
      instrumentId: instrument.id,
      comment: 'Segunda observación',
      observedBy: 'chair-1',
    });

    expect(first.comment).toBe('Primera observación');
    expect(await repository.findLatest(instrument.id)).toEqual(latest);
  }, 5_000);

  it('rejects empty or whitespace-only comments at the database check constraint', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const instrument = await createInstrumentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      title: 'Rúbrica con check',
      status: 'PENDING_APPROVAL',
    });

    await expect(
      repository.create({
        instrumentId: instrument.id,
        comment: '   ',
        observedBy: 'chair-1',
      }),
    ).rejects.toThrow();
  }, 5_000);
});
