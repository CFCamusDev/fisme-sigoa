import { describe, expect, it } from 'vitest';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { PrismaUnitOfWork } from '../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../test/db/use-test-database.js';
import { createCatalogFixture } from '../../../test/factories/catalog.js';
import { createCourseOfferingFixture } from '../../../test/factories/course-offerings.js';
import {
  createCriterionLevelFixture,
  createInstrumentCriterionFixture,
  createInstrumentFixture,
} from '../../../test/factories/instruments.js';
import { createEnrollmentFixture, createStudentFixture } from '../../../test/factories/students.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import { PrismaCourseMeasurementRepository } from '../infrastructure/prisma/prisma-course-measurement-repository.js';
import { PrismaCriterionLevelRepository } from '../infrastructure/prisma/prisma-criterion-level-repository.js';
import { PrismaIndicatorCriterionRepository } from '../infrastructure/prisma/prisma-indicator-criterion-repository.js';
import { PrismaIndicatorRepository } from '../infrastructure/prisma/prisma-indicator-repository.js';
import { PrismaInstrumentCourseReader } from '../infrastructure/prisma/prisma-instrument-course-reader.js';
import { PrismaInstrumentCriterionRepository } from '../infrastructure/prisma/prisma-instrument-criterion-repository.js';
import { PrismaInstrumentRepository } from '../infrastructure/prisma/prisma-instrument-repository.js';
import { PrismaMeasurementRosterReader } from '../infrastructure/prisma/prisma-measurement-roster-reader.js';
import { PrismaStudentRecordRepository } from '../infrastructure/prisma/prisma-student-record-repository.js';
import { InitiateMeasurementUseCase } from './initiate-measurement.js';

describe('InitiateMeasurementUseCase concurrency (PostgreSQL real, HU-058, T-058-21)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);

  const permissionChecker: MeasurementPermissionChecker = {
    async assertAllowedOnResource() {
      // Permitido para aislar la concurrencia del caso de uso
    },
  };

  function makeUseCase() {
    return new InitiateMeasurementUseCase({
      permissionChecker,
      courseReader: new PrismaInstrumentCourseReader(unitOfWork),
      instrumentRepository: new PrismaInstrumentRepository(unitOfWork),
      criterionRepository: new PrismaInstrumentCriterionRepository(unitOfWork),
      levelRepository: new PrismaCriterionLevelRepository(unitOfWork),
      indicatorRepository: new PrismaIndicatorRepository(unitOfWork),
      indicatorCriterionRepository: new PrismaIndicatorCriterionRepository(unitOfWork),
      rosterReader: new PrismaMeasurementRosterReader(unitOfWork),
      courseMeasurementRepository: new PrismaCourseMeasurementRepository(unitOfWork),
      studentRecordRepository: new PrismaStudentRecordRepository(unitOfWork),
      unitOfWork,
      auditLogger: new InMemoryAuditLogger(),
    });
  }

  it('creates one measurement and one record per student under concurrent starts', async () => {
    const offering = await createCourseOfferingFixture(prisma);
    const { currentVersionId } = await createCatalogFixture(prisma);
    const attribute = await prisma.graduateAttribute.findFirstOrThrow({
      where: { versionId: currentVersionId! },
    });
    const s1 = await createStudentFixture(prisma);
    const s2 = await createStudentFixture(prisma);
    await createEnrollmentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      studentId: s1.studentId,
      status: 'ACTIVE',
    });
    await createEnrollmentFixture(prisma, {
      courseOfferingId: offering.courseOfferingId,
      studentId: s2.studentId,
      status: 'DISABLED',
    });

    const useCase = makeUseCase();

    for (let round = 0; round < 3; round++) {
      const instrument = await createInstrumentFixture(prisma, {
        courseOfferingId: offering.courseOfferingId,
        title: `Instrumento concurrencia ${round}`,
        status: 'APPROVED',
      });
      const criterion = await createInstrumentCriterionFixture(prisma, {
        instrumentId: instrument.id,
      });
      await createCriterionLevelFixture(prisma, {
        criterionId: criterion.id,
        score: 20,
      });
      const indicator = await prisma.indicator.create({
        data: {
          instrumentId: instrument.id,
          attributeId: attribute.id,
          code: 'ID01',
          calculationMode: 'SUM',
        },
      });
      await prisma.indicatorCriterion.create({
        data: { indicatorId: indicator.id, criterionId: criterion.id },
      });

      const results = await Promise.all(
        Array.from({ length: 8 }, (_, index) =>
          useCase.execute({
            courseOfferingId: offering.courseOfferingId,
            instrumentId: instrument.id,
            actorId: `teacher-${round}-${index}`,
          }),
        ),
      );

      expect(results).toHaveLength(8);
      expect(results.filter((r) => r.created)).toHaveLength(1);
      expect(new Set(results.map((r) => r.measurement.id)).size).toBe(1);
      for (const result of results) {
        expect(result.studentsTotal).toBe(2);
      }

      const measurementCount = await prisma.courseMeasurement.count({
        where: {
          courseOfferingId: offering.courseOfferingId,
          instrumentId: instrument.id,
        },
      });
      expect(measurementCount).toBe(1);

      const recordsCount = await prisma.studentRecord.count({
        where: { measurementId: results[0]!.measurement.id },
      });
      expect(recordsCount).toBe(2);

      // Control de mecanismo: la restricción única impide duplicar la medición manualmente
      await expect(
        prisma.courseMeasurement.create({
          data: {
            courseOfferingId: offering.courseOfferingId,
            instrumentId: instrument.id,
            status: 'IN_PROGRESS',
            createdBy: 'manual-check',
          },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
    }
  }, 15_000);
});
