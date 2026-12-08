import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CourseMeasurement } from '../domain/entities/course-measurement.js';
import type { StudentRecord } from '../domain/entities/student-record.js';
import {
  CourseMeasurementNotFoundError,
  InvalidNotEvaluatedReasonError,
  MeasurementNotEditableError,
  StudentRecordNotFoundError,
} from '../domain/errors/measurement-errors.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { CriterionScoreRepository } from '../domain/ports/criterion-score-repository.js';
import type { InstrumentCourseReader } from '../domain/ports/instrument-course-reader.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import type { MeasurementThresholdReader } from '../domain/ports/measurement-threshold-reader.js';
import type { StudentRecordRepository } from '../domain/ports/student-record-repository.js';
import { MarkNotEvaluatedUseCase } from './mark-not-evaluated.js';

describe('MarkNotEvaluatedUseCase (HU-058, T-058-23)', () => {
  let permissionChecker: MockProxy<MeasurementPermissionChecker>;
  let courseMeasurementRepository: MockProxy<CourseMeasurementRepository>;
  let studentRecordRepository: MockProxy<StudentRecordRepository>;
  let criterionScoreRepository: MockProxy<CriterionScoreRepository>;
  let courseReader: MockProxy<InstrumentCourseReader>;
  let thresholdReader: MockProxy<MeasurementThresholdReader>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: MarkNotEvaluatedUseCase;

  const NOW = new Date('2026-12-08T10:00:00Z');

  function makeMeasurement(overrides: Partial<CourseMeasurement> = {}): CourseMeasurement {
    return {
      id: 'meas-1',
      courseOfferingId: 'offering-1',
      instrumentId: 'inst-1',
      status: 'IN_PROGRESS',
      observations: null,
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

  function makeRecord(overrides: Partial<StudentRecord> = {}): StudentRecord {
    return {
      id: 'rec-1',
      measurementId: 'meas-1',
      studentId: 'stu-1',
      status: 'EVALUATED',
      notEvaluatedReason: null,
      notEvaluatedDetail: null,
      teacherComment: null,
      createdBy: 'teacher-1',
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    };
  }

  beforeEach(() => {
    permissionChecker = mock<MeasurementPermissionChecker>();
    courseMeasurementRepository = mock<CourseMeasurementRepository>();
    studentRecordRepository = mock<StudentRecordRepository>();
    criterionScoreRepository = mock<CriterionScoreRepository>();
    courseReader = mock<InstrumentCourseReader>();
    thresholdReader = mock<MeasurementThresholdReader>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = new InMemoryAuditLogger();

    unitOfWork.run.mockImplementation(async (work) => work());
    permissionChecker.assertAllowedOnResource.mockResolvedValue();
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValue(makeMeasurement());
    studentRecordRepository.findByMeasurementAndStudentForUpdate.mockResolvedValue(makeRecord());
    criterionScoreRepository.deleteAllByRecord.mockResolvedValue(2);
    courseReader.findCourseOffering.mockResolvedValue({
      id: 'offering-1',
      courseId: 'course-1',
      courseName: 'Ingeniería',
      semesterId: 'sem-1',
      semesterCode: '2026-2',
      teacherId: 'teacher-1',
    });
    thresholdReader.resolve.mockResolvedValue(14);
    studentRecordRepository.update.mockImplementation(async (_id, input) =>
      makeRecord({
        status: input.status,
        notEvaluatedReason: input.notEvaluatedReason,
        notEvaluatedDetail: input.notEvaluatedDetail,
        teacherComment: input.teacherComment,
        updatedBy: input.updatedBy,
      }),
    );

    useCase = new MarkNotEvaluatedUseCase({
      permissionChecker,
      courseMeasurementRepository,
      studentRecordRepository,
      criterionScoreRepository,
      courseReader,
      thresholdReader,
      unitOfWork,
      auditLogger,
    });
  });

  it('rejects a missing reason or OTHER without detail', async () => {
    await expect(
      useCase.execute({
        measurementId: 'meas-1',
        studentId: 'stu-1',
        reason: '',
        actorId: 'teacher-1',
      }),
    ).rejects.toThrow(InvalidNotEvaluatedReasonError);

    await expect(
      useCase.execute({
        measurementId: 'meas-1',
        studentId: 'stu-1',
        reason: 'OTHER',
        detail: '   ',
        actorId: 'teacher-1',
      }),
    ).rejects.toThrow(InvalidNotEvaluatedReasonError);

    expect(criterionScoreRepository.deleteAllByRecord).not.toHaveBeenCalled();
  });

  it('deletes existing scores, marks NOT_EVALUATED and audits state change', async () => {
    const result = await useCase.execute({
      measurementId: 'meas-1',
      studentId: 'stu-1',
      reason: 'DID_NOT_SUBMIT',
      teacherComment: 'No presentó el informe',
      actorId: 'teacher-1',
    });

    expect(courseMeasurementRepository.findByIdForUpdate).toHaveBeenCalledWith('meas-1');
    expect(studentRecordRepository.findByMeasurementAndStudentForUpdate).toHaveBeenCalledWith({
      measurementId: 'meas-1',
      studentId: 'stu-1',
    });
    expect(criterionScoreRepository.deleteAllByRecord).toHaveBeenCalledWith('rec-1');
    expect(result).toMatchObject({
      id: 'rec-1',
      status: 'NOT_EVALUATED',
      notEvaluatedReason: 'DID_NOT_SUBMIT',
      notEvaluatedDetail: null,
      teacherComment: 'No presentó el informe',
      scores: [],
      indicatorResults: [],
      threshold: 14,
    });
    expect(auditLogger.events[0]).toMatchObject({
      action: 'STATE_CHANGE',
      before: { status: 'EVALUATED' },
      after: { status: 'NOT_EVALUATED', reason: 'DID_NOT_SUBMIT' },
    });
  });

  it('is idempotent when repeating on an already NOT_EVALUATED record', async () => {
    studentRecordRepository.findByMeasurementAndStudentForUpdate.mockResolvedValue(
      makeRecord({
        status: 'NOT_EVALUATED',
        notEvaluatedReason: 'DISABLED',
      }),
    );

    const result = await useCase.execute({
      measurementId: 'meas-1',
      studentId: 'stu-1',
      reason: 'DISABLED',
      actorId: 'teacher-1',
    });

    expect(result.status).toBe('NOT_EVALUATED');
    expect(auditLogger.events[0]).toMatchObject({
      action: 'UPDATE',
      before: { status: 'NOT_EVALUATED', reason: 'DISABLED' },
      after: { status: 'NOT_EVALUATED', reason: 'DISABLED' },
    });
  });

  it('checks permission before 404 and handles missing or non-editable entities', async () => {
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValueOnce(null);
    permissionChecker.assertAllowedOnResource.mockRejectedValueOnce(
      new ForbiddenError('Sin permiso'),
    );

    await expect(
      useCase.execute({
        measurementId: 'missing',
        studentId: 'stu-1',
        reason: 'WITHDRAWN',
        actorId: 'teacher-2',
      }),
    ).rejects.toThrow(ForbiddenError);

    courseMeasurementRepository.findByIdForUpdate.mockResolvedValueOnce(null);
    await expect(
      useCase.execute({
        measurementId: 'missing',
        studentId: 'stu-1',
        reason: 'WITHDRAWN',
        actorId: 'teacher-1',
      }),
    ).rejects.toThrow(CourseMeasurementNotFoundError);

    courseMeasurementRepository.findByIdForUpdate.mockResolvedValueOnce(
      makeMeasurement({ status: 'SENT' as CourseMeasurement['status'] }),
    );
    await expect(
      useCase.execute({
        measurementId: 'meas-1',
        studentId: 'stu-1',
        reason: 'WITHDRAWN',
        actorId: 'teacher-1',
      }),
    ).rejects.toThrow(MeasurementNotEditableError);

    studentRecordRepository.findByMeasurementAndStudentForUpdate.mockResolvedValueOnce(null);
    await expect(
      useCase.execute({
        measurementId: 'meas-1',
        studentId: 'missing-stu',
        reason: 'WITHDRAWN',
        actorId: 'teacher-1',
      }),
    ).rejects.toThrow(StudentRecordNotFoundError);
  });
});
