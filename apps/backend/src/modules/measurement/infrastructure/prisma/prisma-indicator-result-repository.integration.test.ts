import { describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createMeasurementScenarioFixture } from '../../../../test/factories/course-measurements.js';
import { createTeacherFixture } from '../../../../test/factories/course-offerings.js';
import { createIndicatorFixture } from '../../../../test/factories/instruments.js';
import type { NewIndicatorResult } from '../../domain/ports/indicator-result-repository.js';
import { PrismaIndicatorResultRepository } from './prisma-indicator-result-repository.js';

describe('PrismaIndicatorResultRepository (PostgreSQL real, HU-060, T-060-14)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaIndicatorResultRepository(unitOfWork);

  async function createScenario(codes: readonly string[]) {
    const teacher = await createTeacherFixture(prisma, { roleCode: null });
    const scenario = await createMeasurementScenarioFixture(prisma, {
      teacherId: teacher.teacherId,
      status: 'REVIEWED',
    });
    const indicators = [];
    for (const code of codes) {
      indicators.push(
        await createIndicatorFixture(prisma, { instrumentId: scenario.instrumentId, code }),
      );
    }
    return { scenario, indicators };
  }

  function resultFor(indicatorId: string, overrides: Partial<NewIndicatorResult> = {}) {
    return {
      indicatorId,
      achievedCount: 15,
      notAchievedCount: 5,
      evaluatedCount: 20,
      percentage: 75,
      threshold: 14,
      target: 70,
      ...overrides,
    } satisfies NewIndicatorResult;
  }

  it('inserts the results and lists them ordered by indicator code', async () => {
    const { scenario, indicators } = await createScenario(['ID02', 'ID01']);
    const [second, first] = indicators;

    const inserted = await repository.insertMany(scenario.measurement.id, [
      resultFor(second!.id, {
        achievedCount: 1,
        notAchievedCount: 2,
        evaluatedCount: 3,
        percentage: 33.33,
      }),
      resultFor(first!.id),
    ]);

    expect(inserted).toHaveLength(2);
    const listed = await repository.listByMeasurement(scenario.measurement.id);
    expect(listed.map((item) => item.indicatorId)).toEqual([first!.id, second!.id]);
    expect(listed[0]).toMatchObject({
      measurementId: scenario.measurement.id,
      achievedCount: 15,
      notAchievedCount: 5,
      evaluatedCount: 20,
      percentage: 75,
      threshold: 14,
      target: 70,
    });
    expect(listed[1]?.percentage).toBe(33.33);
  }, 5_000);

  it('stores a null percentage when nobody was evaluated', async () => {
    const { scenario, indicators } = await createScenario(['ID01']);

    await repository.insertMany(scenario.measurement.id, [
      resultFor(indicators[0]!.id, {
        achievedCount: 0,
        notAchievedCount: 0,
        evaluatedCount: 0,
        percentage: null,
      }),
    ]);

    const [stored] = await repository.listByMeasurement(scenario.measurement.id);
    expect(stored?.percentage).toBeNull();
  }, 5_000);

  it('never overwrites an existing result and returns only the inserted rows', async () => {
    const { scenario, indicators } = await createScenario(['ID01', 'ID02']);
    const [first, second] = indicators;
    await repository.insertMany(scenario.measurement.id, [resultFor(first!.id)]);

    const inserted = await repository.insertMany(scenario.measurement.id, [
      resultFor(first!.id, {
        achievedCount: 1,
        notAchievedCount: 0,
        evaluatedCount: 1,
        percentage: 100,
      }),
      resultFor(second!.id),
    ]);

    expect(inserted.map((item) => item.indicatorId)).toEqual([second!.id]);
    const listed = await repository.listByMeasurement(scenario.measurement.id);
    expect(listed.find((item) => item.indicatorId === first!.id)?.achievedCount).toBe(15);
  }, 5_000);

  it('returns an empty list when there is nothing to insert or list', async () => {
    const { scenario } = await createScenario([]);

    expect(await repository.insertMany(scenario.measurement.id, [])).toEqual([]);
    expect(await repository.listByMeasurement(scenario.measurement.id)).toEqual([]);
  }, 5_000);

  it('keeps a single row per indicator when inserted concurrently in several rounds', async () => {
    for (let round = 0; round < 5; round++) {
      const { scenario, indicators } = await createScenario(['ID01', 'ID02']);
      const items = indicators.map((indicator) => resultFor(indicator.id));

      const outcomes = await Promise.all(
        Array.from({ length: 6 }, () => repository.insertMany(scenario.measurement.id, items)),
      );

      const insertedTotal = outcomes.reduce((total, rows) => total + rows.length, 0);
      expect(insertedTotal).toBe(2);
      expect(await repository.listByMeasurement(scenario.measurement.id)).toHaveLength(2);
    }
  }, 15_000);
});
