import { describe, expect, it } from 'vitest';
import { InMemoryAuditLogger } from '../../../../shared/audit/in-memory-audit-logger.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createReviewedMeasurementFixture } from '../../../../test/factories/course-measurements.js';
import { createTeacherFixture } from '../../../../test/factories/course-offerings.js';
import { GenerateAnnex11UseCase } from '../../application/generate-annex-11.js';
import type { MeasurementPermissionChecker } from '../../domain/ports/measurement-permission-checker.js';
import { PrismaAnnex11SourceReader } from './prisma-annex-11-source-reader.js';
import { PrismaCourseMeasurementRepository } from './prisma-course-measurement-repository.js';
import { PrismaCriterionLevelRepository } from './prisma-criterion-level-repository.js';
import { PrismaCriterionScoreRepository } from './prisma-criterion-score-repository.js';
import { PrismaIndicatorCriterionRepository } from './prisma-indicator-criterion-repository.js';
import { PrismaIndicatorRepository } from './prisma-indicator-repository.js';
import { PrismaIndicatorResultRepository } from './prisma-indicator-result-repository.js';
import { PrismaInstrumentCourseReader } from './prisma-instrument-course-reader.js';
import { PrismaInstrumentCriterionRepository } from './prisma-instrument-criterion-repository.js';
import { PrismaInstrumentRepository } from './prisma-instrument-repository.js';
import { PrismaMeasurementRosterReader } from './prisma-measurement-roster-reader.js';
import { PrismaStudentRecordRepository } from './prisma-student-record-repository.js';

describe('Generate annex 11 concurrency (PostgreSQL real, HU-060, T-060-14)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);

  const permissionChecker: MeasurementPermissionChecker = {
    async assertAllowedOnResource() {
      // Permitido para aislar la concurrencia del bloqueo FOR UPDATE
    },
    async assertAllowed() {
      // Permitido para aislar la concurrencia del bloqueo FOR UPDATE
    },
  };

  function makeUseCase(auditLogger: InMemoryAuditLogger) {
    return new GenerateAnnex11UseCase({
      permissionChecker,
      courseMeasurementRepository: new PrismaCourseMeasurementRepository(unitOfWork),
      courseReader: new PrismaInstrumentCourseReader(unitOfWork),
      instrumentRepository: new PrismaInstrumentRepository(unitOfWork),
      studentRecordRepository: new PrismaStudentRecordRepository(unitOfWork),
      criterionScoreRepository: new PrismaCriterionScoreRepository(unitOfWork),
      criterionRepository: new PrismaInstrumentCriterionRepository(unitOfWork),
      levelRepository: new PrismaCriterionLevelRepository(unitOfWork),
      indicatorRepository: new PrismaIndicatorRepository(unitOfWork),
      indicatorCriterionRepository: new PrismaIndicatorCriterionRepository(unitOfWork),
      indicatorResultRepository: new PrismaIndicatorResultRepository(unitOfWork),
      rosterReader: new PrismaMeasurementRosterReader(unitOfWork),
      sourceReader: new PrismaAnnex11SourceReader(unitOfWork),
      unitOfWork,
      auditLogger,
    });
  }

  it('inserts the indicator results once when generated concurrently', async () => {
    for (let round = 0; round < 5; round++) {
      const teacher = await createTeacherFixture(prisma, { roleCode: null });
      const fixture = await createReviewedMeasurementFixture(prisma, {
        teacherId: teacher.teacherId,
        evaluated: 2,
        achieved: 1,
      });
      const auditLogger = new InMemoryAuditLogger();
      const useCase = makeUseCase(auditLogger);

      const results = await Promise.allSettled(
        Array.from({ length: 6 }, (_, index) =>
          useCase.execute({
            measurementId: fixture.measurementId,
            actorId: `actor-${index}`,
          }),
        ),
      );

      const fulfilled = results.flatMap((result) =>
        result.status === 'fulfilled' ? [result.value] : [],
      );
      expect(fulfilled).toHaveLength(6);
      for (const value of fulfilled) {
        expect(value.indicators).toEqual(fulfilled[0]?.indicators);
        expect(value.indicators[0]).toMatchObject({
          achievedCount: 1,
          notAchievedCount: 1,
          evaluatedCount: 2,
          percentage: 50,
        });
      }

      expect(
        await prisma.indicatorResult.count({ where: { measurementId: fixture.measurementId } }),
      ).toBe(1);
      expect(auditLogger.events.filter((event) => event.action === 'CREATE')).toHaveLength(1);
    }
  }, 15_000);
});
