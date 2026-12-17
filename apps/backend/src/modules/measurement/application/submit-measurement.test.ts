import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CourseMeasurement } from '../domain/entities/course-measurement.js';
import type { StudentRecord } from '../domain/entities/student-record.js';
import {
  CourseMeasurementNotFoundError,
  MeasurementIncompleteError,
  MeasurementInvalidTransitionError,
} from '../domain/errors/measurement-errors.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { CriterionScoreRepository } from '../domain/ports/criterion-score-repository.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import type { MeasurementRosterReader } from '../domain/ports/measurement-roster-reader.js';
import type { StudentRecordRepository } from '../domain/ports/student-record-repository.js';
import { SubmitMeasurementUseCase } from './submit-measurement.js';

describe('SubmitMeasurementUseCase (HU-059, T-059-13)', () => {
  let permissionChecker: MockProxy<MeasurementPermissionChecker>;
  let courseMeasurementRepository: MockProxy<CourseMeasurementRepository>;
  let studentRecordRepository: MockProxy<StudentRecordRepository>;
  let criterionScoreRepository: MockProxy<CriterionScoreRepository>;
  let rosterReader: MockProxy<MeasurementRosterReader>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: SubmitMeasurementUseCase;

  const NOW = new Date('2026-12-08T10:00:00Z');

  function makeMeasurement(overrides: Partial<CourseMeasurement> = {}): CourseMeasurement {
    return {
      id: 'meas-1',
      courseOfferingId: 'offering-1',
      instrumentId: 'inst-1',
      status: 'IN_PROGRESS',
      observations: 'Observación previa',
      parametersUsed: null,
      submittedAt: null,
      reviewedAt: null,
      createdBy: 'teacher-1',
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    };
  }

  function makeRecord(studentId: string, status: StudentRecord['status']): StudentRecord {
    return {
      id: `rec-${studentId}`,
      measurementId: 'meas-1',
      studentId,
      status,
      notEvaluatedReason: status === 'NOT_EVALUATED' ? 'DID_NOT_SUBMIT' : null,
      notEvaluatedDetail: null,
      teacherComment: null,
      createdBy: 'teacher-1',
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
    };
  }

  beforeEach(() => {
    permissionChecker = mock<MeasurementPermissionChecker>();
    courseMeasurementRepository = mock<CourseMeasurementRepository>();
    studentRecordRepository = mock<StudentRecordRepository>();
    criterionScoreRepository = mock<CriterionScoreRepository>();
    rosterReader = mock<MeasurementRosterReader>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = new InMemoryAuditLogger();

    unitOfWork.run.mockImplementation(async (work) => work());
    permissionChecker.assertAllowedOnResource.mockResolvedValue();
    rosterReader.listEnrollments.mockResolvedValue([]);
    criterionScoreRepository.deleteAllByRecord.mockResolvedValue(0);
    studentRecordRepository.update.mockImplementation(async (id, input) => ({
      ...makeRecord(id.replace('rec-', ''), input.status),
      notEvaluatedReason: input.notEvaluatedReason,
      notEvaluatedDetail: input.notEvaluatedDetail,
      teacherComment: input.teacherComment,
      updatedBy: input.updatedBy,
    }));
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValue(makeMeasurement());
    courseMeasurementRepository.transition.mockImplementation(async (input) =>
      makeMeasurement({
        status: input.to,
        observations: input.observations ?? null,
        submittedAt: input.submittedAt ?? null,
        updatedBy: input.actorId,
      }),
    );
    studentRecordRepository.listByMeasurement.mockResolvedValue([
      makeRecord('stu-1', 'EVALUATED'),
      makeRecord('stu-2', 'NOT_EVALUATED'),
    ]);

    useCase = new SubmitMeasurementUseCase({
      permissionChecker,
      courseMeasurementRepository,
      studentRecordRepository,
      criterionScoreRepository,
      rosterReader,
      unitOfWork,
      auditLogger,
      clock: () => NOW,
    });
  });

  it('sends when every record is evaluated or not evaluated and audits the change', async () => {
    const result = await useCase.execute({
      measurementId: 'meas-1',
      actorId: 'teacher-1',
      ip: '127.0.0.1',
    });

    expect(result).toMatchObject({
      id: 'meas-1',
      status: 'SENT',
      observations: null,
      submittedAt: NOW.toISOString(),
      parametersUsed: null,
    });
    expect(courseMeasurementRepository.transition).toHaveBeenCalledWith({
      id: 'meas-1',
      from: 'IN_PROGRESS',
      to: 'SENT',
      actorId: 'teacher-1',
      observations: null,
      submittedAt: NOW,
    });
    expect(permissionChecker.assertAllowedOnResource).toHaveBeenCalledWith({
      actorId: 'teacher-1',
      permission: 'medicion.enviar',
      resource: { type: 'COURSE_OFFERING', id: 'offering-1' },
    });
    expect(auditLogger.events).toHaveLength(1);
    expect(auditLogger.events[0]).toMatchObject({
      action: 'STATE_CHANGE',
      entity: 'CourseMeasurement',
      entityId: 'meas-1',
      actor: 'teacher-1',
      before: { status: 'IN_PROGRESS' },
      after: { status: 'SENT' },
    });
  });

  it('rejects the submission listing the missing students', async () => {
    studentRecordRepository.listByMeasurement.mockResolvedValue([
      makeRecord('stu-1', 'EVALUATED'),
      makeRecord('stu-2', 'PENDING'),
      makeRecord('stu-3', 'PENDING'),
    ]);
    rosterReader.listStudentSummaries.mockResolvedValue([
      { id: 'stu-2', code: '2020001', fullName: 'Ana Prueba' },
      { id: 'stu-3', code: '2020002', fullName: 'Beto Prueba' },
    ]);

    const error = await useCase
      .execute({ measurementId: 'meas-1', actorId: 'teacher-1' })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(MeasurementIncompleteError);
    expect((error as MeasurementIncompleteError).details).toEqual([
      expect.objectContaining({ path: 'records.2020001' }),
      expect.objectContaining({ path: 'records.2020002' }),
    ]);
    expect(rosterReader.listStudentSummaries).toHaveBeenCalledWith(['stu-2', 'stu-3']);
    expect(courseMeasurementRepository.transition).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('rejects a measurement that is not in progress', async () => {
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValue(
      makeMeasurement({ status: 'SENT' }),
    );

    await expect(
      useCase.execute({ measurementId: 'meas-1', actorId: 'teacher-1' }),
    ).rejects.toThrow(MeasurementInvalidTransitionError);

    expect(courseMeasurementRepository.transition).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('fails with not found after checking the permission when the measurement is missing', async () => {
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      useCase.execute({ measurementId: 'meas-x', actorId: 'teacher-1' }),
    ).rejects.toThrow(CourseMeasurementNotFoundError);

    expect(permissionChecker.assertAllowedOnResource).toHaveBeenCalledOnce();
  });

  it('does not change anything when the permission is denied', async () => {
    permissionChecker.assertAllowedOnResource.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({ measurementId: 'meas-1', actorId: 'other-teacher' }),
    ).rejects.toThrow(ForbiddenError);

    expect(studentRecordRepository.listByMeasurement).not.toHaveBeenCalled();
    expect(courseMeasurementRepository.transition).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('reconciles disabled students to NOT_EVALUATED and removes scores before submitting', async () => {
    studentRecordRepository.listByMeasurement.mockResolvedValue([
      makeRecord('stu-1', 'EVALUATED'),
      makeRecord('stu-2', 'PENDING'),
    ]);
    rosterReader.listEnrollments.mockResolvedValue([
      { studentId: 'stu-1', enrollmentStatus: 'ACTIVE' },
      { studentId: 'stu-2', enrollmentStatus: 'DISABLED' },
    ]);

    const result = await useCase.execute({
      measurementId: 'meas-1',
      actorId: 'teacher-1',
    });

    expect(result.status).toBe('SENT');
    expect(criterionScoreRepository.deleteAllByRecord).toHaveBeenCalledWith('rec-stu-2');
    expect(studentRecordRepository.update).toHaveBeenCalledWith('rec-stu-2', {
      status: 'NOT_EVALUATED',
      notEvaluatedReason: 'DISABLED',
      notEvaluatedDetail: null,
      teacherComment: null,
      updatedBy: 'teacher-1',
    });
    expect(auditLogger.events).toHaveLength(2);
    expect(auditLogger.events[0]).toMatchObject({
      action: 'UPDATE',
      entity: 'StudentRecord',
      entityId: 'rec-stu-2',
      before: { status: 'PENDING', notEvaluatedReason: null },
      after: { status: 'NOT_EVALUATED', notEvaluatedReason: 'DISABLED' },
    });
  });
});
