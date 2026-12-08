import { describe, expect, it } from 'vitest';
import { InMemoryAuditLogger } from '../../../../shared/audit/in-memory-audit-logger.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createCatalogFixture } from '../../../../test/factories/catalog.js';
import {
  createCourseMeasurementFixture,
  createStudentRecordFixture,
} from '../../../../test/factories/course-measurements.js';
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import {
  createCriterionLevelFixture,
  createInstrumentCriterionFixture,
  createInstrumentFixture,
} from '../../../../test/factories/instruments.js';
import { createStudentFixture } from '../../../../test/factories/students.js';
import { RegisterScoresUseCase } from '../../application/register-scores.js';
import type { MeasurementPermissionChecker } from '../../domain/ports/measurement-permission-checker.js';
import type { MeasurementThresholdReader } from '../../domain/ports/measurement-threshold-reader.js';
import { PrismaCourseMeasurementRepository } from './prisma-course-measurement-repository.js';
import { PrismaCriterionLevelRepository } from './prisma-criterion-level-repository.js';
import { PrismaCriterionScoreRepository } from './prisma-criterion-score-repository.js';
import { PrismaIndicatorCriterionRepository } from './prisma-indicator-criterion-repository.js';
import { PrismaIndicatorRepository } from './prisma-indicator-repository.js';
import { PrismaInstrumentCourseReader } from './prisma-instrument-course-reader.js';
import { PrismaInstrumentCriterionRepository } from './prisma-instrument-criterion-repository.js';
import { PrismaStudentRecordRepository } from './prisma-student-record-repository.js';

describe('RegisterScoresUseCase concurrency (PostgreSQL real, HU-058, T-058-22)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);

  const permissionChecker: MeasurementPermissionChecker = {
    async assertAllowedOnResource() {
      // Permitido para aislar la concurrencia del bloqueo FOR UPDATE
    },
  };

  const thresholdReader: MeasurementThresholdReader = {
    async resolve() {
      return 14;
    },
  };

  function makeRegisterUseCase() {
    return new RegisterScoresUseCase({
      permissionChecker,
      courseMeasurementRepository: new PrismaCourseMeasurementRepository(unitOfWork),
      studentRecordRepository: new PrismaStudentRecordRepository(unitOfWork),
      criterionScoreRepository: new PrismaCriterionScoreRepository(unitOfWork),
      courseReader: new PrismaInstrumentCourseReader(unitOfWork),
      criterionRepository: new PrismaInstrumentCriterionRepository(unitOfWork),
      levelRepository: new PrismaCriterionLevelRepository(unitOfWork),
      indicatorRepository: new PrismaIndicatorRepository(unitOfWork),
      indicatorCriterionRepository: new PrismaIndicatorCriterionRepository(unitOfWork),
      thresholdReader,
      unitOfWork,
      auditLogger: new InMemoryAuditLogger(),
    });
  }

  it('keeps every score and derives the final status under concurrent saves', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const { currentVersionId } = await createCatalogFixture(prisma);
    const attribute = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: currentVersionId! },
    });
    const useCase = makeRegisterUseCase();

    for (let round = 0; round < 3; round++) {
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        title: `Rúbrica concurrencia ${round}`,
        status: 'APPROVED',
      });

      const criteriaWithLevels: { criterionId: string; levelId: string }[] = [];
      const indicator = await prisma.indicator.create({
        data: {
          instrumentId: instrument.id,
          attributeId: attribute.id,
          code: 'ID01',
          calculationMode: 'SUM',
        },
      });

      for (let i = 1; i <= 6; i++) {
        const criterion = await createInstrumentCriterionFixture(prisma, {
          instrumentId: instrument.id,
          order: i,
        });
        const level = await createCriterionLevelFixture(prisma, {
          criterionId: criterion.id,
          order: 1,
          score: 3,
        });
        await prisma.indicatorCriterion.create({
          data: { indicatorId: indicator.id, criterionId: criterion.id },
        });
        criteriaWithLevels.push({ criterionId: criterion.id, levelId: level.id });
      }

      const measurement = await createCourseMeasurementFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        instrumentId: instrument.id,
      });
      const student = await createStudentFixture(prisma);
      const record = await createStudentRecordFixture(prisma, {
        measurementId: measurement.id,
        studentId: student.studentId,
      });

      await Promise.all(
        criteriaWithLevels.map((item, idx) =>
          useCase.execute({
            measurementId: measurement.id,
            studentId: student.studentId,
            scores: [item],
            actorId: `teacher-${round}-${idx}`,
          }),
        ),
      );

      const finalScores = await prisma.criterionScore.findMany({
        where: { recordId: record.id },
      });
      expect(finalScores).toHaveLength(6);

      const finalRecord = await prisma.studentRecord.findUniqueOrThrow({
        where: { id: record.id },
      });
      expect(finalRecord.status).toBe('EVALUATED');
    }
  }, 15_000);
});
