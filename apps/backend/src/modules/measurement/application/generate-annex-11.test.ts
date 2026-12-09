import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CourseMeasurement } from '../domain/entities/course-measurement.js';
import type { IndicatorResult } from '../domain/entities/indicator-result.js';
import type { StudentRecord, StudentRecordStatus } from '../domain/entities/student-record.js';
import {
  CourseMeasurementNotFoundError,
  MeasurementNotReviewedError,
  MeasurementSnapshotMissingError,
} from '../domain/errors/measurement-errors.js';
import type { Annex11SourceReader } from '../domain/ports/annex-11-source-reader.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { CriterionScoreRepository } from '../domain/ports/criterion-score-repository.js';
import type { IndicatorCriterionRepository } from '../domain/ports/indicator-criterion-repository.js';
import type { IndicatorRepository } from '../domain/ports/indicator-repository.js';
import type {
  IndicatorResultRepository,
  NewIndicatorResult,
} from '../domain/ports/indicator-result-repository.js';
import type { InstrumentCourseReader } from '../domain/ports/instrument-course-reader.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import type { MeasurementRosterReader } from '../domain/ports/measurement-roster-reader.js';
import type { StudentRecordRepository } from '../domain/ports/student-record-repository.js';
import { Annex11ResultsGenerator } from './annex-11-results-generator.js';
import { GenerateAnnex11UseCase } from './generate-annex-11.js';

const NOW = new Date('2026-12-08T10:00:00Z');

class InMemoryIndicatorResultRepository implements IndicatorResultRepository {
  readonly rows: IndicatorResult[] = [];
  insertCalls = 0;

  async listByMeasurement(measurementId: string) {
    return this.rows.filter((row) => row.measurementId === measurementId);
  }

  async insertMany(measurementId: string, items: readonly NewIndicatorResult[]) {
    this.insertCalls += 1;
    const inserted = items.map((item, index) => ({
      id: `result-${this.rows.length + index}`,
      measurementId,
      ...item,
      createdAt: NOW,
    }));
    this.rows.push(...inserted);
    return inserted;
  }
}

describe('GenerateAnnex11UseCase (HU-060, T-060-13)', () => {
  let permissionChecker: MockProxy<MeasurementPermissionChecker>;
  let courseMeasurementRepository: MockProxy<CourseMeasurementRepository>;
  let courseReader: MockProxy<InstrumentCourseReader>;
  let instrumentRepository: MockProxy<InstrumentRepository>;
  let studentRecordRepository: MockProxy<StudentRecordRepository>;
  let criterionScoreRepository: MockProxy<CriterionScoreRepository>;
  let criterionRepository: MockProxy<InstrumentCriterionRepository>;
  let levelRepository: MockProxy<CriterionLevelRepository>;
  let indicatorRepository: MockProxy<IndicatorRepository>;
  let indicatorCriterionRepository: MockProxy<IndicatorCriterionRepository>;
  let rosterReader: MockProxy<MeasurementRosterReader>;
  let sourceReader: MockProxy<Annex11SourceReader>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let resultRepository: InMemoryIndicatorResultRepository;
  let auditLogger: InMemoryAuditLogger;
  let useCase: GenerateAnnex11UseCase;

  function makeMeasurement(overrides: Partial<CourseMeasurement> = {}): CourseMeasurement {
    return {
      id: 'meas-1',
      courseOfferingId: 'offering-1',
      instrumentId: 'inst-1',
      status: 'REVIEWED',
      observations: null,
      parametersUsed: { META_AG: 70, UMBRAL_LOGRADO: 14 },
      submittedAt: NOW,
      reviewedAt: NOW,
      createdBy: 'teacher-1',
      updatedBy: 'president-1',
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    };
  }

  function makeRecord(id: string, status: StudentRecordStatus): StudentRecord {
    return {
      id: `rec-${id}`,
      measurementId: 'meas-1',
      studentId: id,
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

  function useStudents(records: readonly StudentRecord[], scores: Record<string, number>) {
    studentRecordRepository.listByMeasurement.mockResolvedValue(records);
    rosterReader.listStudentSummaries.mockResolvedValue(
      records.map((record) => ({
        id: record.studentId,
        code: `EST-${record.studentId}`,
        fullName: `Estudiante ${record.studentId}`,
      })),
    );
    criterionScoreRepository.listByRecords.mockResolvedValue(
      Object.entries(scores).map(([studentId, score]) => ({
        recordId: `rec-${studentId}`,
        criterionId: 'crit-1',
        levelId: 'level',
        score,
        createdAt: NOW,
        updatedAt: NOW,
      })),
    );
  }

  beforeEach(() => {
    permissionChecker = mock<MeasurementPermissionChecker>();
    courseMeasurementRepository = mock<CourseMeasurementRepository>();
    courseReader = mock<InstrumentCourseReader>();
    instrumentRepository = mock<InstrumentRepository>();
    studentRecordRepository = mock<StudentRecordRepository>();
    criterionScoreRepository = mock<CriterionScoreRepository>();
    criterionRepository = mock<InstrumentCriterionRepository>();
    levelRepository = mock<CriterionLevelRepository>();
    indicatorRepository = mock<IndicatorRepository>();
    indicatorCriterionRepository = mock<IndicatorCriterionRepository>();
    rosterReader = mock<MeasurementRosterReader>();
    sourceReader = mock<Annex11SourceReader>();
    unitOfWork = mock<UnitOfWork>();
    resultRepository = new InMemoryIndicatorResultRepository();
    auditLogger = new InMemoryAuditLogger();

    unitOfWork.run.mockImplementation(async (work) => work());
    permissionChecker.assertAllowedOnResource.mockResolvedValue();
    courseMeasurementRepository.findById.mockResolvedValue(makeMeasurement());
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValue(makeMeasurement());
    courseReader.findCourseOffering.mockResolvedValue({
      id: 'offering-1',
      courseId: 'course-1',
      courseName: 'Programación',
      semesterId: 'sem-1',
      semesterCode: '2026-I',
      teacherId: 'teacher-1',
    });
    instrumentRepository.findById.mockResolvedValue({
      id: 'inst-1',
      courseOfferingId: 'offering-1',
      exampleCode: null,
      isExample: false,
      type: 'RUBRIC',
      title: 'Rúbrica del trabajo final',
      version: 1,
      status: 'APPROVED',
      maxScore: 20,
      sourceInstrumentId: null,
      createdBy: 'teacher-1',
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
    });
    criterionRepository.listByInstrument.mockResolvedValue([
      {
        id: 'crit-1',
        instrumentId: 'inst-1',
        order: 1,
        description: 'Criterio',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);
    levelRepository.listByInstrument.mockResolvedValue(
      [5, 20].map((score, index) => ({
        id: `level-${index}`,
        criterionId: 'crit-1',
        order: index + 1,
        label: `Nivel ${index + 1}`,
        descriptor: 'Descriptor',
        score,
        createdAt: NOW,
        updatedAt: NOW,
      })),
    );
    indicatorRepository.listByInstrument.mockResolvedValue([
      {
        id: 'ind-1',
        instrumentId: 'inst-1',
        attributeId: 'attr-1',
        code: 'ID01',
        calculationMode: 'SUM',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);
    indicatorCriterionRepository.listByInstrument.mockResolvedValue([
      { indicatorId: 'ind-1', criterionId: 'crit-1' },
    ]);
    sourceReader.findCourseSource.mockResolvedValue({
      courseName: 'Programación',
      cycle: 3,
      curriculumNumber: 2,
      teacherName: 'Docente de prueba',
    });
    sourceReader.findAttributeName.mockResolvedValue('Análisis de problemas');
    sourceReader.findApprovedDirectTarget.mockResolvedValue(80);

    useStudents(
      [
        makeRecord('a', 'EVALUATED'),
        makeRecord('b', 'EVALUATED'),
        makeRecord('c', 'NOT_EVALUATED'),
      ],
      { a: 20, b: 5 },
    );

    useCase = new GenerateAnnex11UseCase({
      permissionChecker,
      courseMeasurementRepository,
      courseReader,
      instrumentRepository,
      studentRecordRepository,
      criterionScoreRepository,
      criterionRepository,
      levelRepository,
      indicatorRepository,
      indicatorCriterionRepository,
      indicatorResultRepository: resultRepository,
      rosterReader,
      sourceReader,
      unitOfWork,
      auditLogger,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns the indicator rows with the goal', async () => {
    const result = await useCase.execute({ measurementId: 'meas-1', actorId: 'teacher-1' });

    expect(result.indicators).toEqual([
      {
        indicatorId: 'ind-1',
        code: 'ID01',
        achievedCount: 1,
        notAchievedCount: 1,
        evaluatedCount: 2,
        percentage: 50,
      },
    ]);
    expect(result).toMatchObject({
      threshold: 14,
      goal: 80,
      indirect: null,
      general: {
        attributeName: 'Análisis de problemas',
        courseName: 'Programación',
        cycleAndCurriculum: 'Ciclo 3 · Currículo 2',
        evidence: 'Rúbrica del trabajo final',
        teacherName: 'Docente de prueba',
        semesterCode: '2026-I',
      },
    });
    expect(permissionChecker.assertAllowedOnResource).toHaveBeenCalledWith({
      actorId: 'teacher-1',
      permission: 'medicion.ver',
      resource: { type: 'COURSE_OFFERING', id: 'offering-1' },
    });
  });

  it('excludes not evaluated students from the totals but lists them in the record', async () => {
    const result = await useCase.execute({ measurementId: 'meas-1', actorId: 'teacher-1' });

    expect(result.indicators[0]?.evaluatedCount).toBe(2);
    expect(result.students.map((student) => [student.code, student.status])).toEqual([
      ['EST-a', 'EVALUATED'],
      ['EST-b', 'EVALUATED'],
      ['EST-c', 'NOT_EVALUATED'],
    ]);
    expect(result.students.map((student) => student.number)).toEqual([1, 2, 3]);
    expect(result.students[0]?.scores).toEqual([
      { indicatorId: 'ind-1', normalizedScore: 20, achieved: true },
    ]);
    expect(result.students[2]).toMatchObject({ scores: [], notEvaluatedReason: 'DID_NOT_SUBMIT' });
  });

  it('persists the results once and audits the creation', async () => {
    await useCase.execute({ measurementId: 'meas-1', actorId: 'teacher-1', ip: '10.0.0.1' });

    expect(resultRepository.rows).toHaveLength(1);
    expect(resultRepository.rows[0]).toMatchObject({
      indicatorId: 'ind-1',
      achievedCount: 1,
      notAchievedCount: 1,
      evaluatedCount: 2,
      percentage: 50,
      threshold: 14,
      target: 80,
    });
    expect(auditLogger.events).toHaveLength(1);
    expect(auditLogger.events[0]).toMatchObject({
      action: 'CREATE',
      entity: 'IndicatorResult',
      entityId: 'meas-1',
      actor: 'teacher-1',
      before: null,
    });
  });

  it('reads the stored results without inserting or auditing again', async () => {
    await useCase.execute({ measurementId: 'meas-1', actorId: 'teacher-1' });
    auditLogger.clear();
    sourceReader.findApprovedDirectTarget.mockResolvedValue(95);

    const second = await useCase.execute({ measurementId: 'meas-1', actorId: 'teacher-1' });

    expect(resultRepository.insertCalls).toBe(1);
    expect(auditLogger.events).toHaveLength(0);
    expect(second.goal).toBe(80);
  });

  it('falls back to the goal of the snapshot when the plan has no direct target', async () => {
    sourceReader.findApprovedDirectTarget.mockResolvedValue(null);

    const result = await useCase.execute({ measurementId: 'meas-1', actorId: 'teacher-1' });

    expect(result.goal).toBe(70);
  });

  it('uses the threshold of the snapshot instead of the current parameter', async () => {
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValue(
      makeMeasurement({ parametersUsed: { META_AG: 70, UMBRAL_LOGRADO: 4 } }),
    );

    const result = await useCase.execute({ measurementId: 'meas-1', actorId: 'teacher-1' });

    expect(result.threshold).toBe(4);
    expect(result.indicators[0]).toMatchObject({ achievedCount: 2, notAchievedCount: 0 });
  });

  it('rejects the request when the permission is denied', async () => {
    permissionChecker.assertAllowedOnResource.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(
      useCase.execute({ measurementId: 'meas-1', actorId: 'other-teacher' }),
    ).rejects.toThrow(ForbiddenError);

    expect(courseMeasurementRepository.findByIdForUpdate).not.toHaveBeenCalled();
    expect(resultRepository.insertCalls).toBe(0);
    expect(auditLogger.events).toHaveLength(0);
  });

  it('rejects a measurement that is not reviewed', async () => {
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValue(
      makeMeasurement({ status: 'SENT', parametersUsed: null }),
    );

    await expect(
      useCase.execute({ measurementId: 'meas-1', actorId: 'teacher-1' }),
    ).rejects.toThrow(MeasurementNotReviewedError);

    expect(resultRepository.insertCalls).toBe(0);
    expect(auditLogger.events).toHaveLength(0);
  });

  it('rejects a reviewed measurement whose snapshot has no threshold', async () => {
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValue(
      makeMeasurement({ parametersUsed: { META_AG: 70 } }),
    );

    await expect(
      useCase.execute({ measurementId: 'meas-1', actorId: 'teacher-1' }),
    ).rejects.toThrow(MeasurementSnapshotMissingError);
  });

  it('rejects an unknown measurement', async () => {
    courseMeasurementRepository.findById.mockResolvedValue(null);

    await expect(
      useCase.execute({ measurementId: 'missing', actorId: 'teacher-1' }),
    ).rejects.toThrow(CourseMeasurementNotFoundError);
  });

  it('delegates the calculation to the shared generator', async () => {
    const spy = vi.spyOn(Annex11ResultsGenerator.prototype, 'generateForReviewed');

    const result = await useCase.execute({
      measurementId: 'meas-1',
      actorId: 'teacher-1',
      ip: '203.0.113.9',
    });

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith({
      measurement: expect.objectContaining({ id: 'meas-1', status: 'REVIEWED' }),
      actorId: 'teacher-1',
      ip: '203.0.113.9',
    });
    expect(result.measurement.id).toBe('meas-1');
  });
});
