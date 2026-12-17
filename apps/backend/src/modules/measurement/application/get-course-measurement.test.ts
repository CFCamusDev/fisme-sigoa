import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { CourseMeasurement } from '../domain/entities/course-measurement.js';
import type { Instrument } from '../domain/entities/instrument.js';
import type { StudentRecord } from '../domain/entities/student-record.js';
import { CourseMeasurementNotFoundError } from '../domain/errors/measurement-errors.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { CriterionScoreRepository } from '../domain/ports/criterion-score-repository.js';
import type { IndicatorCriterionRepository } from '../domain/ports/indicator-criterion-repository.js';
import type { IndicatorRepository } from '../domain/ports/indicator-repository.js';
import type { InstrumentCourseReader } from '../domain/ports/instrument-course-reader.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import type { MeasurementRosterReader } from '../domain/ports/measurement-roster-reader.js';
import type { MeasurementThresholdReader } from '../domain/ports/measurement-threshold-reader.js';
import type { StudentRecordRepository } from '../domain/ports/student-record-repository.js';
import { GetCourseMeasurementUseCase } from './get-course-measurement.js';

describe('GetCourseMeasurementUseCase (HU-058, INC-2)', () => {
  let permissionChecker: MockProxy<MeasurementPermissionChecker>;
  let courseReader: MockProxy<InstrumentCourseReader>;
  let instrumentRepository: MockProxy<InstrumentRepository>;
  let courseMeasurementRepository: MockProxy<CourseMeasurementRepository>;
  let studentRecordRepository: MockProxy<StudentRecordRepository>;
  let criterionScoreRepository: MockProxy<CriterionScoreRepository>;
  let criterionRepository: MockProxy<InstrumentCriterionRepository>;
  let levelRepository: MockProxy<CriterionLevelRepository>;
  let indicatorRepository: MockProxy<IndicatorRepository>;
  let indicatorCriterionRepository: MockProxy<IndicatorCriterionRepository>;
  let rosterReader: MockProxy<MeasurementRosterReader>;
  let thresholdReader: MockProxy<MeasurementThresholdReader>;
  let useCase: GetCourseMeasurementUseCase;

  const NOW = new Date('2026-12-08T10:00:00Z');

  const instrument: Instrument = {
    id: 'inst-1',
    courseOfferingId: 'offering-1',
    exampleCode: null,
    isExample: false,
    type: 'RUBRIC',
    title: 'Rúbrica Proyecto',
    version: 1,
    status: 'APPROVED',
    maxScore: 20,
    sourceInstrumentId: null,
    createdBy: 'teacher-1',
    updatedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
  };

  const measurement: CourseMeasurement = {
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
  };

  beforeEach(() => {
    permissionChecker = mock<MeasurementPermissionChecker>();
    courseReader = mock<InstrumentCourseReader>();
    instrumentRepository = mock<InstrumentRepository>();
    courseMeasurementRepository = mock<CourseMeasurementRepository>();
    studentRecordRepository = mock<StudentRecordRepository>();
    criterionScoreRepository = mock<CriterionScoreRepository>();
    criterionRepository = mock<InstrumentCriterionRepository>();
    levelRepository = mock<CriterionLevelRepository>();
    indicatorRepository = mock<IndicatorRepository>();
    indicatorCriterionRepository = mock<IndicatorCriterionRepository>();
    rosterReader = mock<MeasurementRosterReader>();
    thresholdReader = mock<MeasurementThresholdReader>();

    permissionChecker.assertAllowedOnResource.mockResolvedValue();
    courseReader.findCourseOffering.mockResolvedValue({
      id: 'offering-1',
      courseId: 'course-1',
      courseName: 'Ingeniería de Software',
      semesterId: 'sem-1',
      semesterCode: '2026-2',
      teacherId: 'teacher-1',
    });
    instrumentRepository.findById.mockResolvedValue(instrument);
    courseMeasurementRepository.findByOfferingAndInstrument.mockResolvedValue(measurement);
    criterionRepository.listByInstrument.mockResolvedValue([
      {
        id: 'crit-1',
        instrumentId: 'inst-1',
        order: 1,
        description: 'Diseño',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);
    levelRepository.listByInstrument.mockResolvedValue([
      {
        id: 'lvl-1',
        criterionId: 'crit-1',
        order: 1,
        label: 'Logrado',
        descriptor: 'Cumple',
        score: 20,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);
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
    ]);
    thresholdReader.resolve.mockResolvedValue(14);
    rosterReader.listEnrollments.mockResolvedValue([
      { studentId: 'stu-1', enrollmentStatus: 'ACTIVE' },
      { studentId: 'stu-2', enrollmentStatus: 'DISABLED' },
    ]);
    rosterReader.listStudentSummaries.mockResolvedValue([
      { id: 'stu-1', code: '2020001', fullName: 'Ana Pérez' },
      { id: 'stu-2', code: '2020002', fullName: 'Luis Torres' },
    ]);

    useCase = new GetCourseMeasurementUseCase({
      permissionChecker,
      courseReader,
      instrumentRepository,
      courseMeasurementRepository,
      studentRecordRepository,
      criterionScoreRepository,
      criterionRepository,
      levelRepository,
      indicatorRepository,
      indicatorCriterionRepository,
      rosterReader,
      thresholdReader,
    });
  });

  it('returns enrolled students, scores and indicator results without personal contact fields', async () => {
    rosterReader.listEnrollments.mockResolvedValueOnce([
      { studentId: 'stu-1', enrollmentStatus: 'ACTIVE' },
      { studentId: 'stu-2', enrollmentStatus: 'ACTIVE' },
    ]);
    const records: StudentRecord[] = [
      {
        id: 'rec-1',
        measurementId: 'meas-1',
        studentId: 'stu-1',
        status: 'EVALUATED',
        notEvaluatedReason: null,
        notEvaluatedDetail: null,
        teacherComment: 'Aprobado',
        createdBy: 'teacher-1',
        updatedBy: 'teacher-1',
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'rec-2',
        measurementId: 'meas-1',
        studentId: 'stu-2',
        status: 'PENDING',
        notEvaluatedReason: null,
        notEvaluatedDetail: null,
        teacherComment: null,
        createdBy: 'teacher-1',
        updatedBy: null,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];
    studentRecordRepository.listByMeasurement.mockResolvedValue(records);
    criterionScoreRepository.listByRecords.mockResolvedValue([
      {
        recordId: 'rec-1',
        criterionId: 'crit-1',
        levelId: 'lvl-1',
        score: 20,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);

    const result = await useCase.execute({
      courseOfferingId: 'offering-1',
      instrumentId: 'inst-1',
      actorId: 'teacher-1',
    });

    expect(result.threshold).toBe(14);
    expect(result.records).toHaveLength(2);
    expect(result.records[0]?.student).toEqual({
      id: 'stu-1',
      code: '2020001',
      fullName: 'Ana Pérez',
      enrollmentStatus: 'ACTIVE',
    });
    expect(result.records[0]?.indicatorResults[0]).toMatchObject({
      normalizedScore: 20,
      achieved: true,
    });
    expect(result.records[1]?.indicatorResults[0]).toMatchObject({
      normalizedScore: null,
      achieved: null,
    });
    expect(JSON.stringify(result)).not.toContain('dni');
    expect(JSON.stringify(result)).not.toContain('email');
  });

  it('checks permission before 404 when measurement has not started', async () => {
    courseMeasurementRepository.findByOfferingAndInstrument.mockResolvedValueOnce(null);
    await expect(
      useCase.execute({
        courseOfferingId: 'offering-1',
        instrumentId: 'inst-1',
        actorId: 'teacher-1',
      }),
    ).rejects.toThrow(CourseMeasurementNotFoundError);

    courseReader.findCourseOffering.mockClear();
    permissionChecker.assertAllowedOnResource.mockRejectedValueOnce(
      new ForbiddenError('Sin permiso'),
    );
    await expect(
      useCase.execute({
        courseOfferingId: 'missing',
        instrumentId: 'inst-1',
        actorId: 'other-teacher',
      }),
    ).rejects.toThrow(ForbiddenError);
    expect(courseReader.findCourseOffering).not.toHaveBeenCalled();
  });

  it('derives NOT_EVALUATED with reason DISABLED for a disabled student with PENDING record', async () => {
    criterionScoreRepository.listByRecords.mockResolvedValue([]);
    rosterReader.listEnrollments.mockResolvedValue([
      { studentId: 'stu-1', enrollmentStatus: 'DISABLED' },
    ]);
    studentRecordRepository.listByMeasurement.mockResolvedValue([
      {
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
      },
    ]);

    const result = await useCase.execute({
      courseOfferingId: 'offering-1',
      instrumentId: 'inst-1',
      actorId: 'teacher-1',
    });

    expect(result.records[0]).toMatchObject({
      studentId: 'stu-1',
      status: 'NOT_EVALUATED',
      notEvaluatedReason: 'DISABLED',
      scores: [],
      indicatorResults: [],
      student: { enrollmentStatus: 'DISABLED' },
    });
  });
});
