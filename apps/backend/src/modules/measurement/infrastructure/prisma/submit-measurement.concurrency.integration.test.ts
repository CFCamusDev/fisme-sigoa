import { describe, expect, it } from 'vitest';
import { InMemoryAuditLogger } from '../../../../shared/audit/in-memory-audit-logger.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createTeacherFixture } from '../../../../test/factories/course-offerings.js';
import { createMeasurementScenarioFixture } from '../../../../test/factories/course-measurements.js';
import { MarkNotEvaluatedUseCase } from '../../application/mark-not-evaluated.js';
import { SubmitMeasurementUseCase } from '../../application/submit-measurement.js';
import {
  MeasurementInvalidTransitionError,
  MeasurementNotEditableError,
} from '../../domain/errors/measurement-errors.js';
import type { MeasurementPermissionChecker } from '../../domain/ports/measurement-permission-checker.js';
import type { MeasurementThresholdReader } from '../../domain/ports/measurement-threshold-reader.js';
import { PrismaCourseMeasurementRepository } from './prisma-course-measurement-repository.js';
import { PrismaCriterionScoreRepository } from './prisma-criterion-score-repository.js';
import { PrismaInstrumentCourseReader } from './prisma-instrument-course-reader.js';
import { PrismaMeasurementRosterReader } from './prisma-measurement-roster-reader.js';
import { PrismaStudentRecordRepository } from './prisma-student-record-repository.js';

describe('SubmitMeasurementUseCase concurrency (PostgreSQL real, HU-059, T-059-16)', () => {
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

  const thresholdReader: MeasurementThresholdReader = {
    async resolve() {
      return 14;
    },
  };

  function makeSubmitUseCase(auditLogger = new InMemoryAuditLogger()) {
    return new SubmitMeasurementUseCase({
      permissionChecker,
      courseMeasurementRepository: new PrismaCourseMeasurementRepository(unitOfWork),
      studentRecordRepository: new PrismaStudentRecordRepository(unitOfWork),
      criterionScoreRepository: new PrismaCriterionScoreRepository(unitOfWork),
      rosterReader: new PrismaMeasurementRosterReader(unitOfWork),
      unitOfWork,
      auditLogger,
    });
  }

  it('lets exactly one of N simultaneous submits win across several rounds', async () => {
    for (let round = 0; round < 3; round++) {
      const scenario = await createMeasurementScenarioFixture(prisma, {
        teacherId: (await createTeacherFixture(prisma, { roleCode: null })).teacherId,
      });
      const auditLogger = new InMemoryAuditLogger();
      const useCase = makeSubmitUseCase(auditLogger);

      const results = await Promise.allSettled(
        Array.from({ length: 6 }, (_, index) =>
          useCase.execute({ measurementId: scenario.measurement.id, actorId: `teacher-${index}` }),
        ),
      );

      const fulfilled = results.filter((result) => result.status === 'fulfilled');
      const rejected = results.filter(
        (result): result is PromiseRejectedResult => result.status === 'rejected',
      );
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(5);
      for (const result of rejected) {
        expect(result.reason).toBeInstanceOf(MeasurementInvalidTransitionError);
      }
      expect(auditLogger.events).toHaveLength(1);

      const row = await prisma.courseMeasurement.findUniqueOrThrow({
        where: { id: scenario.measurement.id },
      });
      expect(row.status).toBe('SENT');
      expect(row.submittedAt).not.toBeNull();
    }
  }, 15_000);

  it('serializes a submit against concurrent score registration', async () => {
    const markUseCase = new MarkNotEvaluatedUseCase({
      permissionChecker,
      courseMeasurementRepository: new PrismaCourseMeasurementRepository(unitOfWork),
      studentRecordRepository: new PrismaStudentRecordRepository(unitOfWork),
      criterionScoreRepository: new PrismaCriterionScoreRepository(unitOfWork),
      courseReader: new PrismaInstrumentCourseReader(unitOfWork),
      thresholdReader,
      unitOfWork,
      auditLogger: new InMemoryAuditLogger(),
    });

    for (let round = 0; round < 4; round++) {
      const scenario = await createMeasurementScenarioFixture(prisma, {
        teacherId: (await createTeacherFixture(prisma, { roleCode: null })).teacherId,
        recordStatuses: ['EVALUATED', 'EVALUATED'],
      });
      const studentId = scenario.studentIds[0]!;
      const submitUseCase = makeSubmitUseCase();

      const [submitResult, markResult] = await Promise.allSettled([
        submitUseCase.execute({ measurementId: scenario.measurement.id, actorId: 'teacher-1' }),
        markUseCase.execute({
          measurementId: scenario.measurement.id,
          studentId,
          reason: 'DID_NOT_SUBMIT',
          actorId: 'teacher-1',
        }),
      ]);

      expect(submitResult.status).toBe('fulfilled');
      const measurement = await prisma.courseMeasurement.findUniqueOrThrow({
        where: { id: scenario.measurement.id },
      });
      expect(measurement.status).toBe('SENT');

      const record = await prisma.studentRecord.findFirstOrThrow({
        where: { measurementId: scenario.measurement.id, studentId },
      });
      if (markResult.status === 'fulfilled') {
        // La escritura entró antes del envío: nada cambia después de enviar.
        expect(record.updatedAt.getTime()).toBeLessThanOrEqual(measurement.submittedAt!.getTime());
        expect(record.status).toBe('NOT_EVALUATED');
      } else {
        expect(markResult.reason).toBeInstanceOf(MeasurementNotEditableError);
        expect(record.status).toBe('EVALUATED');
      }
    }
  }, 15_000);

  it('reconciles disabled students once under concurrent submits', async () => {
    const scenario = await createMeasurementScenarioFixture(prisma, {
      teacherId: (await createTeacherFixture(prisma, { roleCode: null })).teacherId,
      recordStatuses: ['EVALUATED', 'PENDING'],
    });
    const disabledStudentId = scenario.studentIds[1]!;
    await prisma.enrollment.updateMany({
      where: {
        courseOfferingId: scenario.courseOfferingId,
        studentId: disabledStudentId,
      },
      data: { status: 'DISABLED' },
    });

    const auditLogger = new InMemoryAuditLogger();
    const useCase = makeSubmitUseCase(auditLogger);

    const results = await Promise.allSettled(
      Array.from({ length: 4 }, (_, index) =>
        useCase.execute({ measurementId: scenario.measurement.id, actorId: `teacher-${index}` }),
      ),
    );

    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(3);
    for (const result of rejected) {
      expect(result.reason).toBeInstanceOf(MeasurementInvalidTransitionError);
    }

    const record = await prisma.studentRecord.findFirstOrThrow({
      where: { measurementId: scenario.measurement.id, studentId: disabledStudentId },
    });
    expect(record.status).toBe('NOT_EVALUATED');
    expect(record.notEvaluatedReason).toBe('DISABLED');

    const recordAudits = auditLogger.events.filter((event) => event.entity === 'StudentRecord');
    expect(recordAudits).toHaveLength(1);
  }, 15_000);
});
