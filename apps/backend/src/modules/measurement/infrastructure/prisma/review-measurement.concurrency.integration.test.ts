import { describe, expect, it } from 'vitest';
import { InMemoryAuditLogger } from '../../../../shared/audit/in-memory-audit-logger.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createTeacherFixture } from '../../../../test/factories/course-offerings.js';
import {
  createMeasurementScenarioFixture,
  createSentMeasurementWithIndicatorFixture,
} from '../../../../test/factories/course-measurements.js';
import { ReturnMeasurementUseCase } from '../../application/return-measurement.js';
import { Annex11ResultsGenerator } from '../../application/annex-11-results-generator.js';
import { GenerateAnnex11UseCase } from '../../application/generate-annex-11.js';
import { ReviewMeasurementUseCase } from '../../application/review-measurement.js';
import {
  MeasurementInvalidTransitionError,
  MeasurementNotReviewedError,
} from '../../domain/errors/measurement-errors.js';
import type { MeasurementParametersReader } from '../../domain/ports/measurement-parameters-reader.js';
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

describe('Review and return measurement concurrency (PostgreSQL real, HU-059, T-059-18)', () => {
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

  const parametersReader: MeasurementParametersReader = {
    async resolveAll() {
      return { META_AG: 70, UMBRAL_LOGRADO: 14 };
    },
  };

  function makeGeneratorDeps(auditLogger: InMemoryAuditLogger) {
    return {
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
      auditLogger,
    };
  }

  function makeAnnexRead(auditLogger: InMemoryAuditLogger) {
    return new GenerateAnnex11UseCase({
      permissionChecker,
      courseMeasurementRepository: new PrismaCourseMeasurementRepository(unitOfWork),
      unitOfWork,
      ...makeGeneratorDeps(auditLogger),
    });
  }

  function makeReview(auditLogger = new InMemoryAuditLogger()) {
    return new ReviewMeasurementUseCase({
      permissionChecker,
      courseMeasurementRepository: new PrismaCourseMeasurementRepository(unitOfWork),
      courseReader: new PrismaInstrumentCourseReader(unitOfWork),
      parametersReader,
      annexGenerator: new Annex11ResultsGenerator(makeGeneratorDeps(auditLogger)),
      unitOfWork,
      auditLogger,
    });
  }

  function makeReturn(auditLogger = new InMemoryAuditLogger()) {
    return new ReturnMeasurementUseCase({
      permissionChecker,
      courseMeasurementRepository: new PrismaCourseMeasurementRepository(unitOfWork),
      unitOfWork,
      auditLogger,
    });
  }

  it('lets exactly one of N simultaneous reviews win and keeps a single snapshot', async () => {
    for (let round = 0; round < 3; round++) {
      const scenario = await createMeasurementScenarioFixture(prisma, {
        teacherId: (await createTeacherFixture(prisma, { roleCode: null })).teacherId,
        status: 'SENT',
        submittedAt: new Date('2026-05-10T10:00:00.000Z'),
      });
      const auditLogger = new InMemoryAuditLogger();
      const useCase = makeReview(auditLogger);

      const results = await Promise.allSettled(
        Array.from({ length: 6 }, (_, index) =>
          useCase.execute({
            measurementId: scenario.measurement.id,
            actorId: `president-${index}`,
          }),
        ),
      );

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      for (const result of results) {
        if (result.status === 'rejected') {
          expect(result.reason).toBeInstanceOf(MeasurementInvalidTransitionError);
        }
      }
      expect(auditLogger.events).toHaveLength(1);

      const row = await prisma.courseMeasurement.findUniqueOrThrow({
        where: { id: scenario.measurement.id },
      });
      expect(row.status).toBe('REVIEWED');
      expect(row.parametersUsed).toEqual({ META_AG: 70, UMBRAL_LOGRADO: 14 });
    }
  }, 15_000);

  it('lets exactly one of a review and a return win across several rounds', async () => {
    for (let round = 0; round < 4; round++) {
      const scenario = await createMeasurementScenarioFixture(prisma, {
        teacherId: (await createTeacherFixture(prisma, { roleCode: null })).teacherId,
        status: 'SENT',
        submittedAt: new Date('2026-05-10T10:00:00.000Z'),
      });
      const auditLogger = new InMemoryAuditLogger();

      const [reviewResult, returnResult] = await Promise.allSettled([
        makeReview(auditLogger).execute({
          measurementId: scenario.measurement.id,
          actorId: 'president-1',
        }),
        makeReturn(auditLogger).execute({
          measurementId: scenario.measurement.id,
          observations: 'Corregir el criterio 1',
          actorId: 'president-2',
        }),
      ]);

      const fulfilledCount = [reviewResult, returnResult].filter(
        (result) => result.status === 'fulfilled',
      ).length;
      expect(fulfilledCount).toBe(1);
      expect(auditLogger.events).toHaveLength(1);

      const row = await prisma.courseMeasurement.findUniqueOrThrow({
        where: { id: scenario.measurement.id },
      });
      if (reviewResult.status === 'fulfilled') {
        expect(row.status).toBe('REVIEWED');
        expect(row.parametersUsed).not.toBeNull();
        expect(row.observations).toBeNull();
      } else {
        expect(row.status).toBe('IN_PROGRESS');
        expect(row.parametersUsed).toBeNull();
        expect(row.observations).toBe('Corregir el criterio 1');
      }
    }
  }, 15_000);

  it('generates the annex results exactly once when the review runs concurrently', async () => {
    for (let round = 0; round < 3; round++) {
      const fixture = await createSentMeasurementWithIndicatorFixture(prisma, {
        teacherId: (await createTeacherFixture(prisma, { roleCode: null })).teacherId,
      });
      const auditLogger = new InMemoryAuditLogger();
      const useCase = makeReview(auditLogger);

      const results = await Promise.allSettled(
        Array.from({ length: 6 }, (_, index) =>
          useCase.execute({ measurementId: fixture.measurementId, actorId: `president-${index}` }),
        ),
      );

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      for (const result of results) {
        if (result.status === 'rejected') {
          expect(result.reason).toBeInstanceOf(MeasurementInvalidTransitionError);
        }
      }
      expect(
        await prisma.indicatorResult.count({ where: { measurementId: fixture.measurementId } }),
      ).toBe(1);
      expect(auditLogger.events.filter((event) => event.entity === 'IndicatorResult')).toHaveLength(
        1,
      );
      expect(
        auditLogger.events.filter((event) => event.entity === 'CourseMeasurement'),
      ).toHaveLength(1);
    }
  }, 15_000);

  it('never duplicates results when an annex 11 read runs while the review commits', async () => {
    for (let round = 0; round < 3; round++) {
      const fixture = await createSentMeasurementWithIndicatorFixture(prisma, {
        teacherId: (await createTeacherFixture(prisma, { roleCode: null })).teacherId,
      });
      const auditLogger = new InMemoryAuditLogger();
      const review = makeReview(auditLogger);
      const annexRead = makeAnnexRead(auditLogger);

      const [reviewed, ...reads] = await Promise.allSettled([
        review.execute({ measurementId: fixture.measurementId, actorId: 'president-1' }),
        ...Array.from({ length: 4 }, () =>
          annexRead.execute({ measurementId: fixture.measurementId, actorId: 'teacher-1' }),
        ),
      ]);

      expect(reviewed.status).toBe('fulfilled');
      for (const read of reads) {
        if (read.status === 'rejected') {
          expect(read.reason).toBeInstanceOf(MeasurementNotReviewedError);
        }
      }
      expect(
        await prisma.indicatorResult.count({ where: { measurementId: fixture.measurementId } }),
      ).toBe(1);
      expect(auditLogger.events.filter((event) => event.entity === 'IndicatorResult')).toHaveLength(
        1,
      );
    }
  }, 15_000);
});
