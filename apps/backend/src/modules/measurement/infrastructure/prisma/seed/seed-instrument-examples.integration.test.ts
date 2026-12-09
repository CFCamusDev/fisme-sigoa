import { describe, expect, it } from 'vitest';
import { useTestDatabase } from '../../../../../test/db/use-test-database.js';
import { INSTRUMENT_EXAMPLES } from './instrument-examples.js';
import { seedInstrumentExamples } from './seed-instrument-examples.js';

describe('seedInstrumentExamples (PostgreSQL real, HU-055, INC-2)', () => {
  const { getPrisma } = useTestDatabase();

  it('inserts the four examples as approved without course', async () => {
    const prisma = getPrisma();

    await seedInstrumentExamples(prisma);

    const instruments = await prisma.instrument.findMany({
      where: { exampleCode: { in: INSTRUMENT_EXAMPLES.map((item) => item.exampleCode) } },
      include: { criteria: { include: { levels: true } } },
      orderBy: { exampleCode: 'asc' },
    });

    expect(instruments).toHaveLength(4);
    for (const instrument of instruments) {
      expect(instrument.courseOfferingId).toBeNull();
      expect(instrument.status).toBe('APPROVED');
      expect(instrument.createdBy).toBeNull();
      expect(instrument.criteria.length).toBeGreaterThan(0);
      for (const criterion of instrument.criteria) {
        expect(criterion.levels.length).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('is idempotent', async () => {
    const prisma = getPrisma();

    await seedInstrumentExamples(prisma);
    await seedInstrumentExamples(prisma);

    const count = await prisma.instrument.count({
      where: { exampleCode: { not: null } },
    });
    expect(count).toBe(4);
  });

  it('keeps one row per example when two seeds run at the same time', async () => {
    const prisma = getPrisma();

    await Promise.all([seedInstrumentExamples(prisma), seedInstrumentExamples(prisma)]);

    const count = await prisma.instrument.count({
      where: { exampleCode: { not: null } },
    });
    expect(count).toBe(4);
  });
});
