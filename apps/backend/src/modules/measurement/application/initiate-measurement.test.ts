import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CourseMeasurement } from '../domain/entities/course-measurement.js';
import type { Instrument } from '../domain/entities/instrument.js';
import type { StudentRecord } from '../domain/entities/student-record.js';
import {
  InstrumentCourseOfferingNotFoundError,
  InstrumentNotFoundError,
} from '../domain/errors/instrument-errors.js';
import {
  CourseHasNoEnrolledStudentsError,
  InstrumentNotMeasurableError,
  MeasurementInstrumentMismatchError,
  MeasurementInstrumentNotApprovedError,
} from '../domain/errors/measurement-errors.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { IndicatorCriterionRepository } from '../domain/ports/indicator-criterion-repository.js';
import type { IndicatorRepository } from '../domain/ports/indicator-repository.js';
import type { InstrumentCourseReader } from '../domain/ports/instrument-course-reader.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import type { MeasurementRosterReader } from '../domain/ports/measurement-roster-reader.js';
import type { StudentRecordRepository } from '../domain/ports/student-record-repository.js';
import { InitiateMeasurementUseCase } from './initiate-measurement.js';

describe('InitiateMeasurementUseCase (HU-058, T-058-21)', () => {
  let permissionChecker: MockProxy<MeasurementPermissionChecker>;
  let courseReader: MockProxy<InstrumentCourseReader>;
  let instrumentRepository: MockProxy<InstrumentRepository>;
  let criterionRepository: MockProxy<InstrumentCriterionRepository>;
  let levelRepository: MockProxy<CriterionLevelRepository>;
  let indicatorRepository: MockProxy<IndicatorRepository>;
  let indicatorCriterionRepository: MockProxy<IndicatorCriterionRepository>;
  let rosterReader: MockProxy<MeasurementRosterReader>;
  let courseMeasurementRepository: MockProxy<CourseMeasurementRepository>;
  let studentRecordRepository: MockProxy<StudentRecordRepository>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: InitiateMeasurementUseCase;

  const NOW = new Date('2026-12-08T10:00:00Z');

  function makeInstrument(overrides: Partial<Instrument> = {}): Instrument {
    return {
      id: 'inst-1',
      courseOfferingId: 'offering-1',
      exampleCode: null,
      isExample: false,
      type: 'RUBRIC',
      title: 'Rúbrica de Proyecto',
      version: 1,
      status: 'APPROVED',
      maxScore: 20,
      sourceInstrumentId: null,
      createdBy: 'teacher-1',
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    };
  }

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

  function makeRecord(studentId: string, id = `rec-${studentId}`): StudentRecord {
    return {
      id,
      measurementId: 'meas-1',
      studentId,
      status: 'PENDING',
      notEvaluatedReason: null,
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
    courseReader = mock<InstrumentCourseReader>();
    instrumentRepository = mock<InstrumentRepository>();
    criterionRepository = mock<InstrumentCriterionRepository>();
    levelRepository = mock<CriterionLevelRepository>();
    indicatorRepository = mock<IndicatorRepository>();
    indicatorCriterionRepository = mock<IndicatorCriterionRepository>();
    rosterReader = mock<MeasurementRosterReader>();
    courseMeasurementRepository = mock<CourseMeasurementRepository>();
    studentRecordRepository = mock<StudentRecordRepository>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = new InMemoryAuditLogger();

    unitOfWork.run.mockImplementation(async (work) => work());
    permissionChecker.assertAllowedOnResource.mockResolvedValue();
    courseReader.findCourseOffering.mockResolvedValue({
      id: 'offering-1',
      courseId: 'course-1',
      courseName: 'Ingeniería de Software',
      semesterId: 'sem-1',
      semesterCode: '2026-2',
      teacherId: 'teacher-1',
    });
    instrumentRepository.findById.mockResolvedValue(makeInstrument());
    criterionRepository.listByInstrument.mockResolvedValue([
      {
        id: 'crit-1',
        instrumentId: 'inst-1',
        order: 1,
        description: 'C1',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);
    levelRepository.listByInstrument.mockResolvedValue([
      {
        id: 'lvl-1',
        criterionId: 'crit-1',
        order: 1,
        label: 'Alto',
        descriptor: 'Desc',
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
    rosterReader.listEnrollments.mockResolvedValue([
      { studentId: 'stu-1', enrollmentStatus: 'ACTIVE' },
      { studentId: 'stu-2', enrollmentStatus: 'DISABLED' },
    ]);

    useCase = new InitiateMeasurementUseCase({
      permissionChecker,
      courseReader,
      instrumentRepository,
      criterionRepository,
      levelRepository,
      indicatorRepository,
      indicatorCriterionRepository,
      rosterReader,
      courseMeasurementRepository,
      studentRecordRepository,
      unitOfWork,
      auditLogger,
    });
  });

  it('loads every enrolled student as pending', async () => {
    const measurement = makeMeasurement();
    rosterReader.listEnrollments.mockResolvedValueOnce([
      { studentId: 'stu-1', enrollmentStatus: 'ACTIVE' },
      { studentId: 'stu-2', enrollmentStatus: 'ACTIVE' },
    ]);
    courseMeasurementRepository.createIfAbsent.mockResolvedValue({ measurement, created: true });
    studentRecordRepository.createMissing.mockResolvedValue(2);
    studentRecordRepository.listByMeasurement.mockResolvedValue([
      makeRecord('stu-1'),
      makeRecord('stu-2'),
    ]);

    const result = await useCase.execute({
      courseOfferingId: 'offering-1',
      instrumentId: 'inst-1',
      actorId: 'teacher-1',
    });

    expect(result).toEqual({
      measurement: {
        id: 'meas-1',
        courseOfferingId: 'offering-1',
        instrumentId: 'inst-1',
        status: 'IN_PROGRESS',
        observations: null,
        submittedAt: null,
        reviewedAt: null,
        createdAt: NOW.toISOString(),
      },
      created: true,
      studentsLoaded: 2,
      studentsTotal: 2,
    });
    expect(studentRecordRepository.createMissing).toHaveBeenCalledWith({
      measurementId: 'meas-1',
      studentIds: ['stu-1', 'stu-2'],
      actorId: 'teacher-1',
    });
    expect(auditLogger.events).toEqual([
      {
        action: 'CREATE',
        entity: 'CourseMeasurement',
        entityId: 'meas-1',
        actor: 'teacher-1',
        ip: undefined,
        before: null,
        after: { instrumentId: 'inst-1', studentsLoaded: 2 },
      },
    ]);
  });

  it('reuses existing measurement and loads only missing students on retry', async () => {
    const measurement = makeMeasurement();
    courseMeasurementRepository.createIfAbsent.mockResolvedValue({ measurement, created: false });
    studentRecordRepository.createMissing.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    studentRecordRepository.listByMeasurement.mockResolvedValue([
      makeRecord('stu-1'),
      makeRecord('stu-2'),
      makeRecord('stu-3'),
    ]);

    const withNewStudent = await useCase.execute({
      courseOfferingId: 'offering-1',
      instrumentId: 'inst-1',
      actorId: 'teacher-1',
    });
    expect(withNewStudent.created).toBe(false);
    expect(withNewStudent.studentsLoaded).toBe(1);
    expect(withNewStudent.studentsTotal).toBe(3);
    expect(auditLogger.events).toHaveLength(1);
    expect(auditLogger.events[0]).toMatchObject({
      action: 'UPDATE',
      before: { studentsTotal: 2 },
      after: { studentsTotal: 3 },
    });

    const withoutNewStudents = await useCase.execute({
      courseOfferingId: 'offering-1',
      instrumentId: 'inst-1',
      actorId: 'teacher-1',
    });
    expect(withoutNewStudents.studentsLoaded).toBe(0);
    expect(auditLogger.events).toHaveLength(1);
  });

  it('checks permission before touching repositories', async () => {
    permissionChecker.assertAllowedOnResource.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(
      useCase.execute({
        courseOfferingId: 'offering-1',
        instrumentId: 'inst-1',
        actorId: 'teacher-2',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(courseReader.findCourseOffering).not.toHaveBeenCalled();
    expect(courseMeasurementRepository.createIfAbsent).not.toHaveBeenCalled();
  });

  it('rejects missing course offering, missing or mismatched or unapproved instrument', async () => {
    courseReader.findCourseOffering.mockResolvedValueOnce(null);
    await expect(
      useCase.execute({ courseOfferingId: 'missing', instrumentId: 'inst-1', actorId: 't1' }),
    ).rejects.toThrow(InstrumentCourseOfferingNotFoundError);

    instrumentRepository.findById.mockResolvedValueOnce(null);
    await expect(
      useCase.execute({ courseOfferingId: 'offering-1', instrumentId: 'missing', actorId: 't1' }),
    ).rejects.toThrow(InstrumentNotFoundError);

    instrumentRepository.findById.mockResolvedValueOnce(
      makeInstrument({ courseOfferingId: 'other-offering' }),
    );
    await expect(
      useCase.execute({ courseOfferingId: 'offering-1', instrumentId: 'inst-1', actorId: 't1' }),
    ).rejects.toThrow(MeasurementInstrumentMismatchError);

    instrumentRepository.findById.mockResolvedValueOnce(makeInstrument({ status: 'DRAFT' }));
    await expect(
      useCase.execute({ courseOfferingId: 'offering-1', instrumentId: 'inst-1', actorId: 't1' }),
    ).rejects.toThrow(MeasurementInstrumentNotApprovedError);
  });

  it('rejects non-measurable instruments (e.g. observation guide with max 0) and empty roster', async () => {
    levelRepository.listByInstrument.mockResolvedValueOnce([
      {
        id: 'lvl-0',
        criterionId: 'crit-1',
        order: 1,
        label: 'Sí',
        descriptor: '',
        score: 0,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);

    await expect(
      useCase.execute({ courseOfferingId: 'offering-1', instrumentId: 'inst-1', actorId: 't1' }),
    ).rejects.toThrow(InstrumentNotMeasurableError);

    rosterReader.listEnrollments.mockResolvedValueOnce([]);
    await expect(
      useCase.execute({ courseOfferingId: 'offering-1', instrumentId: 'inst-1', actorId: 't1' }),
    ).rejects.toThrow(CourseHasNoEnrolledStudentsError);
  });

  it('passes disabledStudentIds to createMissing when enrollments include disabled students', async () => {
    const measurement = makeMeasurement();
    courseMeasurementRepository.createIfAbsent.mockResolvedValue({ measurement, created: true });
    studentRecordRepository.createMissing.mockResolvedValue(2);
    studentRecordRepository.listByMeasurement.mockResolvedValue([
      makeRecord('stu-1'),
      makeRecord('stu-2'),
    ]);
    rosterReader.listEnrollments.mockResolvedValueOnce([
      { studentId: 'stu-1', enrollmentStatus: 'ACTIVE' },
      { studentId: 'stu-2', enrollmentStatus: 'DISABLED' },
    ]);

    await useCase.execute({
      courseOfferingId: 'offering-1',
      instrumentId: 'inst-1',
      actorId: 'teacher-1',
    });

    expect(studentRecordRepository.createMissing).toHaveBeenCalledWith({
      measurementId: 'meas-1',
      studentIds: ['stu-1', 'stu-2'],
      disabledStudentIds: ['stu-2'],
      actorId: 'teacher-1',
    });
  });
});
