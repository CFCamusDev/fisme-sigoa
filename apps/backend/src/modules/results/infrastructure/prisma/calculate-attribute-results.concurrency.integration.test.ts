import { describe, expect, it } from 'vitest';
import { InMemoryAuditLogger } from '../../../../shared/audit/in-memory-audit-logger.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createReviewedAttributeScenario } from '../../../../test/factories/attribute-results.js';
import { createResultsModule } from '../../index.js';
import { ResultsVersionConflictError } from '../../domain/errors/results-errors.js';

const ROUNDS = 3;
const CALLERS = 8;

describe('Attribute results concurrency (PostgreSQL real, HU-061, T-061-18)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);

  function makeModule(auditLogger: InMemoryAuditLogger) {
    return createResultsModule({
      dbProvider: unitOfWork,
      unitOfWork,
      auditLogger,
      permissionChecker: {
        async assertAllowed() {
          // Permitido para aislar la concurrencia del bloqueo del semestre
        },
      },
      parametersReader: {
        async resolveAll() {
          return { PESO_DIRECTA: 70, PESO_INDIRECTA: 30, META_AG: 70 };
        },
      },
    });
  }

  it('persists a single version 1 when 8 first reads run at once', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const scenario = await createReviewedAttributeScenario(prisma);
      const auditLogger = new InMemoryAuditLogger();
      const { calculateAttributeResults } = makeModule(auditLogger);

      const settled = await Promise.allSettled(
        Array.from({ length: CALLERS }, (_, index) =>
          calculateAttributeResults.execute({
            semesterCode: scenario.semesterCode,
            actorId: `actor-${index}`,
          }),
        ),
      );

      const fulfilled = settled.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value] : [],
      );
      expect(fulfilled).toHaveLength(CALLERS);
      for (const value of fulfilled) {
        expect(value.version).toBe(1);
        expect(value.results).toEqual(fulfilled[0]?.results);
        expect(value.calculatedBy).toBe(fulfilled[0]?.calculatedBy);
      }
      expect(
        await prisma.attributeResult.count({ where: { semesterId: scenario.semesterId } }),
      ).toBe(1);
      expect(auditLogger.events.filter((event) => event.action === 'CREATE')).toHaveLength(1);
    }
  }, 15_000);

  it('lets exactly one of 8 simultaneous recalculations with the same base version win', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const scenario = await createReviewedAttributeScenario(prisma);
      const auditLogger = new InMemoryAuditLogger();
      const { calculateAttributeResults, recalculateAttributeResults } = makeModule(auditLogger);
      await calculateAttributeResults.execute({
        semesterCode: scenario.semesterCode,
        actorId: 'actor-seed',
      });

      const settled = await Promise.allSettled(
        Array.from({ length: CALLERS }, (_, index) =>
          recalculateAttributeResults.execute({
            semesterCode: scenario.semesterCode,
            baseVersion: 1,
            actorId: `actor-${index}`,
          }),
        ),
      );

      const fulfilled = settled.filter((result) => result.status === 'fulfilled');
      const rejected = settled.flatMap((result) =>
        result.status === 'rejected' ? [result.reason as unknown] : [],
      );
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(CALLERS - 1);
      for (const reason of rejected) {
        expect(reason).toBeInstanceOf(ResultsVersionConflictError);
      }
      expect(
        await prisma.attributeResult.count({ where: { semesterId: scenario.semesterId } }),
      ).toBe(2);
      expect(
        await prisma.attributeResult.count({
          where: { semesterId: scenario.semesterId, version: 2 },
        }),
      ).toBe(1);
      expect(auditLogger.events.filter((event) => event.action === 'UPDATE')).toHaveLength(1);
    }
  }, 15_000);
});
