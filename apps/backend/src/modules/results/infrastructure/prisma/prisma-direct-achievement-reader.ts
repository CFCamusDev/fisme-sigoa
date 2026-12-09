import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';
import type {
  DirectAchievementReader,
  DirectAttributeSource,
} from '../../domain/ports/direct-achievement-reader.js';

interface Accumulator {
  achieved: number;
  evaluated: number;
  thresholds: Set<number>;
  measurementIds: Set<string>;
  pendingMeasurementIds: Set<string>;
}

export class PrismaDirectAchievementReader implements DirectAchievementReader {
  constructor(private readonly dbProvider: DbProvider) {}

  async listBySemester(semesterId: string): Promise<readonly DirectAttributeSource[]> {
    const measurements = await this.dbProvider.get().courseMeasurement.findMany({
      where: { status: 'REVIEWED', courseOffering: { semesterId } },
      select: {
        id: true,
        instrument: { select: { indicators: { select: { id: true, attributeId: true } } } },
        indicatorResults: {
          select: {
            indicatorId: true,
            achievedCount: true,
            evaluatedCount: true,
            threshold: true,
          },
        },
      },
    });

    const byAttribute = new Map<string, Accumulator>();
    const accumulatorOf = (attributeId: string): Accumulator => {
      const existing = byAttribute.get(attributeId);
      if (existing) {
        return existing;
      }
      const created: Accumulator = {
        achieved: 0,
        evaluated: 0,
        thresholds: new Set(),
        measurementIds: new Set(),
        pendingMeasurementIds: new Set(),
      };
      byAttribute.set(attributeId, created);
      return created;
    };

    for (const measurement of measurements) {
      const attributeByIndicator = new Map(
        measurement.instrument.indicators.map((indicator) => [indicator.id, indicator.attributeId]),
      );
      const withResults = new Set<string>();

      for (const result of measurement.indicatorResults) {
        const attributeId = attributeByIndicator.get(result.indicatorId);
        if (!attributeId) {
          continue;
        }
        const accumulator = accumulatorOf(attributeId);
        accumulator.achieved += result.achievedCount;
        accumulator.evaluated += result.evaluatedCount;
        accumulator.thresholds.add(result.threshold.toNumber());
        accumulator.measurementIds.add(measurement.id);
        withResults.add(attributeId);
      }

      for (const attributeId of new Set(attributeByIndicator.values())) {
        if (!withResults.has(attributeId)) {
          accumulatorOf(attributeId).pendingMeasurementIds.add(measurement.id);
        }
      }
    }

    return [...byAttribute.entries()].map(([attributeId, accumulator]) => ({
      attributeId,
      achieved: accumulator.achieved,
      evaluated: accumulator.evaluated,
      thresholds: [...accumulator.thresholds].sort((a, b) => a - b),
      measurementsConsidered: accumulator.measurementIds.size,
      pendingMeasurements: accumulator.pendingMeasurementIds.size,
    }));
  }
}
