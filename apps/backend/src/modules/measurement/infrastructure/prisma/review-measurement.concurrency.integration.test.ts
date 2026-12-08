import { describe, expect, it } from 'vitest';
import { InMemoryAuditLogger } from '../../../../shared/audit/in-memory-audit-logger.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createTeacherFixture } from '../../../../test/factories/course-offerings.js';
import { createMeasurementScenarioFixture } from '../../../../test/factories/course-measurements.js';
import { ReturnMeasurementUseCase } from '../../application/return-measurement.js';
import { ReviewMeasurementUseCase } from '../../application/review-measurement.js';
import { MeasurementInvalidTransitionError } from '../../domain/errors/measurement-errors.js';
import type { MeasurementParametersReader } from '../../domain/ports/measurement-parameters-reader.js';
import type { MeasurementPermissionChecker } from '../../domain/ports/measurement-permission-checker.js';
import { PrismaCourseMeasurementRepository } from './prisma-course-measurement-repository.js';
import { PrismaInstrumentCourseReader } from './prisma-instrument-course-reader.js';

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

  function makeReview(auditLogger = new InMemoryAuditLogger()) {
    return new ReviewMeasurementUseCase({
      permissionChecker,
      courseMeasurementRepository: new PrismaCourseMeasurementRepository(unitOfWork),
      courseReader: new PrismaInstrumentCourseReader(unitOfWork),
      parametersReader,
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
});
