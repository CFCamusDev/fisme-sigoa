import { courseMeasurementDetailResponseSchema } from '@sigoa/shared';
import {
  InstrumentCourseOfferingNotFoundError,
  InstrumentNotFoundError,
} from '../domain/errors/instrument-errors.js';
import {
  CourseMeasurementNotFoundError,
  MeasurementInstrumentMismatchError,
} from '../domain/errors/measurement-errors.js';
import { resolveDisabledRecord } from '../domain/policies/disabled-student-record.js';
import { calculateIndicatorResults } from '../domain/policies/measurement-scoring.js';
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
import type {
  GetCourseMeasurementQuery,
  GetCourseMeasurementResult,
} from './get-course-measurement.types.js';

export interface GetCourseMeasurementDependencies {
  readonly permissionChecker: MeasurementPermissionChecker;
  readonly courseReader: InstrumentCourseReader;
  readonly instrumentRepository: InstrumentRepository;
  readonly courseMeasurementRepository: CourseMeasurementRepository;
  readonly studentRecordRepository: StudentRecordRepository;
  readonly criterionScoreRepository: CriterionScoreRepository;
  readonly criterionRepository: InstrumentCriterionRepository;
  readonly levelRepository: CriterionLevelRepository;
  readonly indicatorRepository: IndicatorRepository;
  readonly indicatorCriterionRepository: IndicatorCriterionRepository;
  readonly rosterReader: MeasurementRosterReader;
  readonly thresholdReader: MeasurementThresholdReader;
}

/**
 * Obtiene la vista completa de una medición iniciada con los registros de todos los
 * estudiantes, sus puntajes, resultados por indicador y umbral vigente (RF-058, CA1, CA4).
 */
export class GetCourseMeasurementUseCase {
  constructor(private readonly deps: GetCourseMeasurementDependencies) {}

  async execute(query: GetCourseMeasurementQuery): Promise<GetCourseMeasurementResult> {
    await this.deps.permissionChecker.assertAllowedOnResource({
      actorId: query.actorId,
      permission: 'medicion.ver',
      resource: { type: 'COURSE_OFFERING', id: query.courseOfferingId },
    });

    const offering = await this.deps.courseReader.findCourseOffering(query.courseOfferingId);
    if (!offering) {
      throw new InstrumentCourseOfferingNotFoundError(query.courseOfferingId);
    }

    const instrument = await this.deps.instrumentRepository.findById(query.instrumentId);
    if (!instrument) {
      throw new InstrumentNotFoundError(query.instrumentId);
    }

    if (instrument.courseOfferingId !== offering.id) {
      throw new MeasurementInstrumentMismatchError(instrument.id, offering.id);
    }

    const measurement = await this.deps.courseMeasurementRepository.findByOfferingAndInstrument({
      courseOfferingId: offering.id,
      instrumentId: instrument.id,
    });
    if (!measurement) {
      throw new CourseMeasurementNotFoundError(`${offering.id}:${instrument.id}`);
    }

    const [records, enrollments, criteria, levels, indicators, links, threshold] =
      await Promise.all([
        this.deps.studentRecordRepository.listByMeasurement(measurement.id),
        this.deps.rosterReader.listEnrollments(offering.id),
        this.deps.criterionRepository.listByInstrument(instrument.id),
        this.deps.levelRepository.listByInstrument(instrument.id),
        this.deps.indicatorRepository.listByInstrument(instrument.id),
        this.deps.indicatorCriterionRepository.listByInstrument(instrument.id),
        this.deps.thresholdReader.resolve(offering.semesterCode),
      ]);

    const [studentSummaries, allScores] = await Promise.all([
      this.deps.rosterReader.listStudentSummaries(records.map((record) => record.studentId)),
      this.deps.criterionScoreRepository.listByRecords(records.map((record) => record.id)),
    ]);

    const enrollmentByStudentId = new Map(
      enrollments.map((enrollment) => [enrollment.studentId, enrollment.enrollmentStatus]),
    );
    const studentById = new Map(studentSummaries.map((student) => [student.id, student]));

    const scoresByRecordId = new Map<string, (typeof allScores)[number][]>();
    for (const score of allScores) {
      const list = scoresByRecordId.get(score.recordId) ?? [];
      list.push(score);
      scoresByRecordId.set(score.recordId, list);
    }

    const levelsByCriterionId = new Map<string, (typeof levels)[number][]>();
    for (const level of levels) {
      const list = levelsByCriterionId.get(level.criterionId) ?? [];
      list.push(level);
      levelsByCriterionId.set(level.criterionId, list);
    }

    const criterionIdsByIndicatorId = new Map<string, string[]>();
    for (const link of links) {
      const list = criterionIdsByIndicatorId.get(link.indicatorId) ?? [];
      list.push(link.criterionId);
      criterionIdsByIndicatorId.set(link.indicatorId, list);
    }

    const indicatorInputs = indicators.map((indicator) => ({
      indicatorId: indicator.id,
      code: indicator.code,
      attributeId: indicator.attributeId,
      calculationMode: indicator.calculationMode,
      criterionIds: criterionIdsByIndicatorId.get(indicator.id) ?? [],
    }));

    const criterionInputs = criteria.map((criterion) => ({
      id: criterion.id,
      levels: (levelsByCriterionId.get(criterion.id) ?? []).map((level) => ({
        score: level.score,
      })),
    }));

    const recordDtos = records
      .map((record) => {
        const student = studentById.get(record.studentId);
        const enrollmentStatus = enrollmentByStudentId.get(record.studentId) ?? null;
        const effectiveRecord = resolveDisabledRecord(record, enrollmentStatus);
        const recordScores =
          effectiveRecord.status === 'NOT_EVALUATED' ? [] : (scoresByRecordId.get(record.id) ?? []);
        const scoresByCriterionId = new Map(
          recordScores.map((score) => [score.criterionId, score.score]),
        );

        const indicatorResults =
          effectiveRecord.status === 'NOT_EVALUATED'
            ? []
            : calculateIndicatorResults({
                indicators: indicatorInputs,
                criteria: criterionInputs,
                scoresByCriterionId,
                threshold,
              });

        return {
          id: effectiveRecord.id,
          measurementId: effectiveRecord.measurementId,
          studentId: effectiveRecord.studentId,
          status: effectiveRecord.status,
          notEvaluatedReason: effectiveRecord.notEvaluatedReason,
          notEvaluatedDetail: effectiveRecord.notEvaluatedDetail,
          teacherComment: effectiveRecord.teacherComment,
          scores: recordScores.map((score) => ({
            criterionId: score.criterionId,
            levelId: score.levelId,
            score: score.score,
          })),
          indicatorResults,
          threshold,
          updatedAt: effectiveRecord.updatedAt.toISOString(),
          student: {
            id: effectiveRecord.studentId,
            code: student?.code ?? '',
            fullName: student?.fullName ?? '',
            enrollmentStatus,
          },
        };
      })
      .sort((a, b) => {
        const nameCmp = a.student.fullName.localeCompare(b.student.fullName, 'es');
        if (nameCmp !== 0) {
          return nameCmp;
        }
        return a.student.code.localeCompare(b.student.code, 'es');
      });

    return courseMeasurementDetailResponseSchema.parse({
      courseOffering: {
        id: offering.id,
        courseName: offering.courseName,
        semesterCode: offering.semesterCode,
      },
      instrument: {
        id: instrument.id,
        type: instrument.type,
        title: instrument.title,
        version: instrument.version,
        status: instrument.status,
        maxScore: instrument.maxScore,
        criteria: criteria.map((criterion) => ({
          id: criterion.id,
          order: criterion.order,
          description: criterion.description,
          levels: (levelsByCriterionId.get(criterion.id) ?? []).map((level) => ({
            id: level.id,
            order: level.order,
            label: level.label,
            descriptor: level.descriptor,
            score: level.score,
          })),
        })),
        indicators: indicatorInputs.map(({ indicatorId, ...rest }) => ({
          id: indicatorId,
          ...rest,
        })),
      },
      measurement: {
        id: measurement.id,
        courseOfferingId: measurement.courseOfferingId,
        instrumentId: measurement.instrumentId,
        status: measurement.status,
        observations: measurement.observations,
        submittedAt: measurement.submittedAt?.toISOString() ?? null,
        reviewedAt: measurement.reviewedAt?.toISOString() ?? null,
        createdAt: measurement.createdAt.toISOString(),
      },
      threshold,
      records: recordDtos,
    });
  }
}
