import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CourseMeasurement } from '../domain/entities/course-measurement.js';
import type { CriterionLevel } from '../domain/entities/criterion-level.js';
import type { CriterionScore } from '../domain/entities/criterion-score.js';
import type { StudentRecord } from '../domain/entities/student-record.js';
import {
  CourseMeasurementNotFoundError,
  DisabledStudentNotScorableError,
  InvalidScoreSelectionError,
  MeasurementNotEditableError,
  StudentRecordNotFoundError,
} from '../domain/errors/measurement-errors.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { CriterionScoreRepository } from '../domain/ports/criterion-score-repository.js';
import type { IndicatorCriterionRepository } from '../domain/ports/indicator-criterion-repository.js';
import type { IndicatorRepository } from '../domain/ports/indicator-repository.js';
import type { InstrumentCourseReader } from '../domain/ports/instrument-course-reader.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import type { MeasurementRosterReader } from '../domain/ports/measurement-roster-reader.js';
import type { MeasurementThresholdReader } from '../domain/ports/measurement-threshold-reader.js';
import type { StudentRecordRepository } from '../domain/ports/student-record-repository.js';
import { RegisterScoresUseCase } from './register-scores.js';

describe('RegisterScoresUseCase (HU-058, T-058-22)', () => {
  let permissionChecker: MockProxy<MeasurementPermissionChecker>;
  let courseMeasurementRepository: MockProxy<CourseMeasurementRepository>;
  let studentRecordRepository: MockProxy<StudentRecordRepository>;
  let criterionScoreRepository: MockProxy<CriterionScoreRepository>;
  let courseReader: MockProxy<InstrumentCourseReader>;
  let criterionRepository: MockProxy<InstrumentCriterionRepository>;
  let levelRepository: MockProxy<CriterionLevelRepository>;
  let indicatorRepository: MockProxy<IndicatorRepository>;
  let indicatorCriterionRepository: MockProxy<IndicatorCriterionRepository>;
  let rosterReader: MockProxy<MeasurementRosterReader>;
  let thresholdReader: MockProxy<MeasurementThresholdReader>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: RegisterScoresUseCase;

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
      status: 'PENDING',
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

  const levels: CriterionLevel[] = [
    {
      id: 'lvl-1-13',
      criterionId: 'crit-1',
      order: 1,
      label: 'En proceso',
      descriptor: 'Desc',
      score: 13,
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: 'lvl-1-14',
      criterionId: 'crit-1',
      order: 2,
      label: 'Logrado',
      descriptor: 'Desc',
      score: 14,
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: 'lvl-1-20',
      criterionId: 'crit-1',
      order: 3,
      label: 'Destacado',
      descriptor: 'Desc',
      score: 20,
      createdAt: NOW,
      updatedAt: NOW,
    },
    {
      id: 'lvl-2-20',
      criterionId: 'crit-2',
      order: 1,
      label: 'Destacado',
      descriptor: 'Desc',
      score: 20,
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];

  beforeEach(() => {
    permissionChecker = mock<MeasurementPermissionChecker>();
    courseMeasurementRepository = mock<CourseMeasurementRepository>();
    studentRecordRepository = mock<StudentRecordRepository>();
    criterionScoreRepository = mock<CriterionScoreRepository>();
    courseReader = mock<InstrumentCourseReader>();
    criterionRepository = mock<InstrumentCriterionRepository>();
    levelRepository = mock<CriterionLevelRepository>();
    indicatorRepository = mock<IndicatorRepository>();
    indicatorCriterionRepository = mock<IndicatorCriterionRepository>();
    rosterReader = mock<MeasurementRosterReader>();
    thresholdReader = mock<MeasurementThresholdReader>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = new InMemoryAuditLogger();

    unitOfWork.run.mockImplementation(async (work) => work());
    permissionChecker.assertAllowedOnResource.mockResolvedValue();
    rosterReader.listEnrollments.mockResolvedValue([]);
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValue(makeMeasurement());
    studentRecordRepository.findByMeasurementAndStudentForUpdate.mockResolvedValue(makeRecord());
    criterionRepository.listByInstrument.mockResolvedValue([
      {
        id: 'crit-1',
        instrumentId: 'inst-1',
        order: 1,
        description: 'Criterio 1',
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'crit-2',
        instrumentId: 'inst-1',
        order: 2,
        description: 'Criterio 2',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);
    levelRepository.listByInstrument.mockResolvedValue(levels);
    indicatorRepository.listByInstrument.mockResolvedValue([
      {
        id: 'ind-1',
        instrumentId: 'inst-1',
        attributeId: 'ag-1',
        code: 'ID01',
        calculationMode: 'SUM',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);
    indicatorCriterionRepository.listByInstrument.mockResolvedValue([
      { indicatorId: 'ind-1', criterionId: 'crit-1' },
      { indicatorId: 'ind-1', criterionId: 'crit-2' },
    ]);
    courseReader.findCourseOffering.mockResolvedValue({
      id: 'offering-1',
      courseId: 'course-1',
      courseName: 'Ingeniería',
      semesterId: 'sem-1',
      semesterCode: '2026-2',
      teacherId: 'teacher-1',
    });
    thresholdReader.resolve.mockResolvedValue(14);
    criterionScoreRepository.listByRecord.mockResolvedValue([]);
    criterionScoreRepository.upsertMany.mockResolvedValue();
    criterionScoreRepository.deleteByCriteria.mockResolvedValue(0);
    studentRecordRepository.update.mockImplementation(async (_id, input) =>
      makeRecord({
        status: input.status,
        notEvaluatedReason: input.notEvaluatedReason,
        notEvaluatedDetail: input.notEvaluatedDetail,
        teacherComment: input.teacherComment,
        updatedBy: input.updatedBy,
      }),
    );

    useCase = new RegisterScoresUseCase({
      permissionChecker,
      courseMeasurementRepository,
      studentRecordRepository,
      criterionScoreRepository,
      courseReader,
      criterionRepository,
      levelRepository,
      indicatorRepository,
      indicatorCriterionRepository,
      rosterReader,
      thresholdReader,
      unitOfWork,
      auditLogger,
    });
  });

  it('returns indicator results with the effective threshold', async () => {
    const savedScores: CriterionScore[] = [
      {
        recordId: 'rec-1',
        criterionId: 'crit-1',
        levelId: 'lvl-1-14',
        score: 14,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        recordId: 'rec-1',
        criterionId: 'crit-2',
        levelId: 'lvl-2-20',
        score: 20,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];
    criterionScoreRepository.listByRecord
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(savedScores);
    thresholdReader.resolve.mockResolvedValue(17);

    const result = await useCase.execute({
      measurementId: 'meas-1',
      studentId: 'stu-1',
      scores: [
        { criterionId: 'crit-1', levelId: 'lvl-1-14' },
        { criterionId: 'crit-2', levelId: 'lvl-2-20' },
      ],
      teacherComment: 'Buen desempeño',
      actorId: 'teacher-1',
    });

    expect(courseMeasurementRepository.findByIdForUpdate).toHaveBeenCalledWith('meas-1');
    expect(studentRecordRepository.findByMeasurementAndStudentForUpdate).toHaveBeenCalledWith({
      measurementId: 'meas-1',
      studentId: 'stu-1',
    });
    expect(criterionScoreRepository.upsertMany).toHaveBeenCalledWith('rec-1', [
      { criterionId: 'crit-1', levelId: 'lvl-1-14', score: 14 },
      { criterionId: 'crit-2', levelId: 'lvl-2-20', score: 20 },
    ]);
    expect(result.status).toBe('EVALUATED');
    expect(result.threshold).toBe(17);
    expect(result.indicatorResults[0]).toMatchObject({
      indicatorId: 'ind-1',
      rawScore: 34,
      maxScore: 40,
      normalizedScore: 17,
      achieved: true,
    });
    expect(auditLogger.events[0]).toMatchObject({
      action: 'STATE_CHANGE',
      before: { status: 'PENDING', scoredCriteria: 0 },
      after: { status: 'EVALUATED', scoredCriteria: 2 },
    });
  });

  it('keeps PENDING on partial save and deletes criteria when levelId is null', async () => {
    const partialScores: CriterionScore[] = [
      {
        recordId: 'rec-1',
        criterionId: 'crit-1',
        levelId: 'lvl-1-13',
        score: 13,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];
    criterionScoreRepository.listByRecord
      .mockResolvedValueOnce(partialScores)
      .mockResolvedValueOnce([]);

    const result = await useCase.execute({
      measurementId: 'meas-1',
      studentId: 'stu-1',
      scores: [{ criterionId: 'crit-1', levelId: null }],
      actorId: 'teacher-1',
    });

    expect(criterionScoreRepository.deleteByCriteria).toHaveBeenCalledWith('rec-1', ['crit-1']);
    expect(result.status).toBe('PENDING');
    expect(result.indicatorResults[0]?.achieved).toBeNull();
    expect(auditLogger.events[0]).toMatchObject({
      action: 'UPDATE',
      before: { status: 'PENDING', scoredCriteria: 1 },
      after: { status: 'PENDING', scoredCriteria: 0 },
    });
  });

  it('reactivates a NOT_EVALUATED record when saving scores', async () => {
    studentRecordRepository.findByMeasurementAndStudentForUpdate.mockResolvedValue(
      makeRecord({
        status: 'NOT_EVALUATED',
        notEvaluatedReason: 'DID_NOT_SUBMIT',
        notEvaluatedDetail: null,
      }),
    );
    criterionScoreRepository.listByRecord.mockResolvedValueOnce([]).mockResolvedValueOnce([
      {
        recordId: 'rec-1',
        criterionId: 'crit-1',
        levelId: 'lvl-1-14',
        score: 14,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);

    const result = await useCase.execute({
      measurementId: 'meas-1',
      studentId: 'stu-1',
      scores: [{ criterionId: 'crit-1', levelId: 'lvl-1-14' }],
      actorId: 'teacher-1',
    });

    expect(studentRecordRepository.update).toHaveBeenCalledWith(
      'rec-1',
      expect.objectContaining({
        status: 'PENDING',
        notEvaluatedReason: null,
        notEvaluatedDetail: null,
      }),
    );
    expect(result.status).toBe('PENDING');
    expect(result.notEvaluatedReason).toBeNull();
  });

  it('rejects foreign criteria or levels belonging to another criterion', async () => {
    await expect(
      useCase.execute({
        measurementId: 'meas-1',
        studentId: 'stu-1',
        scores: [{ criterionId: 'foreign-crit', levelId: 'lvl-1-14' }],
        actorId: 'teacher-1',
      }),
    ).rejects.toThrow(InvalidScoreSelectionError);

    await expect(
      useCase.execute({
        measurementId: 'meas-1',
        studentId: 'stu-1',
        scores: [{ criterionId: 'crit-1', levelId: 'lvl-2-20' }],
        actorId: 'teacher-1',
      }),
    ).rejects.toThrow(InvalidScoreSelectionError);
  });

  it('checks permission before 404 and handles missing measurement, missing record or non-editable measurement', async () => {
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValueOnce(null);
    permissionChecker.assertAllowedOnResource.mockRejectedValueOnce(
      new ForbiddenError('Sin permiso'),
    );

    await expect(
      useCase.execute({
        measurementId: 'missing',
        studentId: 'stu-1',
        scores: [{ criterionId: 'crit-1', levelId: 'lvl-1-14' }],
        actorId: 'teacher-2',
      }),
    ).rejects.toThrow(ForbiddenError);

    courseMeasurementRepository.findByIdForUpdate.mockResolvedValueOnce(null);
    await expect(
      useCase.execute({
        measurementId: 'missing',
        studentId: 'stu-1',
        scores: [{ criterionId: 'crit-1', levelId: 'lvl-1-14' }],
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
        scores: [{ criterionId: 'crit-1', levelId: 'lvl-1-14' }],
        actorId: 'teacher-1',
      }),
    ).rejects.toThrow(MeasurementNotEditableError);

    studentRecordRepository.findByMeasurementAndStudentForUpdate.mockResolvedValueOnce(null);
    await expect(
      useCase.execute({
        measurementId: 'meas-1',
        studentId: 'missing-stu',
        scores: [{ criterionId: 'crit-1', levelId: 'lvl-1-14' }],
        actorId: 'teacher-1',
      }),
    ).rejects.toThrow(StudentRecordNotFoundError);
  });

  it('rejects scoring a student whose enrollment is DISABLED', async () => {
    rosterReader.listEnrollments.mockResolvedValueOnce([
      { studentId: 'stu-1', enrollmentStatus: 'DISABLED' },
    ]);

    await expect(
      useCase.execute({
        measurementId: 'meas-1',
        studentId: 'stu-1',
        scores: [{ criterionId: 'crit-1', levelId: 'lvl-1-14' }],
        actorId: 'teacher-1',
      }),
    ).rejects.toThrow(DisabledStudentNotScorableError);

    expect(criterionScoreRepository.upsertMany).not.toHaveBeenCalled();
    expect(studentRecordRepository.update).not.toHaveBeenCalled();
  });
});
