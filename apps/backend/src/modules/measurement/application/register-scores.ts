import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { InstrumentCourseOfferingNotFoundError } from '../domain/errors/instrument-errors.js';
import {
  CourseMeasurementNotFoundError,
  DisabledStudentNotScorableError,
  InvalidScoreSelectionError,
  MeasurementNotEditableError,
  StudentRecordNotFoundError,
} from '../domain/errors/measurement-errors.js';
import {
  calculateIndicatorResults,
  deriveRecordStatus,
} from '../domain/policies/measurement-scoring.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { CriterionScoreRepository } from '../domain/ports/criterion-score-repository.js';
import type { UpsertCriterionScoreItem } from '../domain/ports/criterion-score-repository.js';
import type { IndicatorCriterionRepository } from '../domain/ports/indicator-criterion-repository.js';
import type { IndicatorRepository } from '../domain/ports/indicator-repository.js';
import type { InstrumentCourseReader } from '../domain/ports/instrument-course-reader.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import type { MeasurementRosterReader } from '../domain/ports/measurement-roster-reader.js';
import type { MeasurementThresholdReader } from '../domain/ports/measurement-threshold-reader.js';
import type { StudentRecordRepository } from '../domain/ports/student-record-repository.js';
import type { RegisterScoresCommand, RegisterScoresResult } from './register-scores.types.js';
import { buildStudentRecordDto } from './student-record-dto.js';

export interface RegisterScoresDependencies {
  readonly permissionChecker: MeasurementPermissionChecker;
  readonly courseMeasurementRepository: CourseMeasurementRepository;
  readonly studentRecordRepository: StudentRecordRepository;
  readonly criterionScoreRepository: CriterionScoreRepository;
  readonly courseReader: InstrumentCourseReader;
  readonly criterionRepository: InstrumentCriterionRepository;
  readonly levelRepository: CriterionLevelRepository;
  readonly indicatorRepository: IndicatorRepository;
  readonly indicatorCriterionRepository: IndicatorCriterionRepository;
  readonly rosterReader: MeasurementRosterReader;
  readonly thresholdReader: MeasurementThresholdReader;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

/**
 * Registra o actualiza puntajes parciales por criterio de un estudiante, recalcula su estado y
 * resultados por indicador usando el umbral vigente del semestre y audita en la misma transacción
 * (RF-058, RS-052, RS-002, RS-020).
 */
export class RegisterScoresUseCase {
  constructor(private readonly deps: RegisterScoresDependencies) {}

  async execute(command: RegisterScoresCommand): Promise<RegisterScoresResult> {
    return this.deps.unitOfWork.run(async () => {
      const measurement = await this.deps.courseMeasurementRepository.findByIdForUpdate(
        command.measurementId,
      );

      await this.deps.permissionChecker.assertAllowedOnResource({
        actorId: command.actorId,
        permission: 'medicion.registrar',
        resource: {
          type: 'COURSE_OFFERING',
          id: measurement?.courseOfferingId ?? command.measurementId,
        },
      });

      if (!measurement) {
        throw new CourseMeasurementNotFoundError(command.measurementId);
      }

      if (measurement.status !== 'IN_PROGRESS') {
        throw new MeasurementNotEditableError(measurement.status);
      }

      const record = await this.deps.studentRecordRepository.findByMeasurementAndStudentForUpdate({
        measurementId: measurement.id,
        studentId: command.studentId,
      });
      if (!record) {
        throw new StudentRecordNotFoundError(measurement.id, command.studentId);
      }

      const enrollments = await this.deps.rosterReader.listEnrollments(
        measurement.courseOfferingId,
      );
      const isDisabled = enrollments.some(
        (enrollment) =>
          enrollment.studentId === command.studentId && enrollment.enrollmentStatus === 'DISABLED',
      );
      if (isDisabled) {
        throw new DisabledStudentNotScorableError(command.studentId);
      }

      const [criteria, levels, indicators, links, existingScores, offering] = await Promise.all([
        this.deps.criterionRepository.listByInstrument(measurement.instrumentId),
        this.deps.levelRepository.listByInstrument(measurement.instrumentId),
        this.deps.indicatorRepository.listByInstrument(measurement.instrumentId),
        this.deps.indicatorCriterionRepository.listByInstrument(measurement.instrumentId),
        this.deps.criterionScoreRepository.listByRecord(record.id),
        this.deps.courseReader.findCourseOffering(measurement.courseOfferingId),
      ]);

      if (!offering) {
        throw new InstrumentCourseOfferingNotFoundError(measurement.courseOfferingId);
      }

      const criterionIdSet = new Set(criteria.map((criterion) => criterion.id));
      const levelById = new Map(levels.map((level) => [level.id, level]));

      const upserts: UpsertCriterionScoreItem[] = [];
      const deleteCriterionIds: string[] = [];

      for (const selection of command.scores) {
        if (!criterionIdSet.has(selection.criterionId)) {
          throw new InvalidScoreSelectionError(
            `El criterio «${selection.criterionId}» no pertenece al instrumento de esta medición.`,
          );
        }

        if (selection.levelId === null) {
          deleteCriterionIds.push(selection.criterionId);
          continue;
        }

        const level = levelById.get(selection.levelId);
        if (!level || level.criterionId !== selection.criterionId) {
          throw new InvalidScoreSelectionError(
            `El nivel «${selection.levelId}» no pertenece al criterio «${selection.criterionId}».`,
          );
        }

        upserts.push({
          criterionId: selection.criterionId,
          levelId: level.id,
          score: level.score,
        });
      }

      await this.deps.criterionScoreRepository.upsertMany(record.id, upserts);
      await this.deps.criterionScoreRepository.deleteByCriteria(record.id, deleteCriterionIds);

      const allScores = await this.deps.criterionScoreRepository.listByRecord(record.id);
      const scoresByCriterionId = new Map(
        allScores.map((score) => [score.criterionId, score.score]),
      );

      const nextStatus = deriveRecordStatus(
        criteria.map((criterion) => criterion.id),
        scoresByCriterionId,
      );

      const threshold = await this.deps.thresholdReader.resolve(offering.semesterCode);

      const levelsByCriterionId = new Map<string, { score: number }[]>();
      for (const level of levels) {
        const list = levelsByCriterionId.get(level.criterionId) ?? [];
        list.push({ score: level.score });
        levelsByCriterionId.set(level.criterionId, list);
      }

      const criterionIdsByIndicatorId = new Map<string, string[]>();
      for (const link of links) {
        const list = criterionIdsByIndicatorId.get(link.indicatorId) ?? [];
        list.push(link.criterionId);
        criterionIdsByIndicatorId.set(link.indicatorId, list);
      }

      const indicatorResults = calculateIndicatorResults({
        indicators: indicators.map((indicator) => ({
          indicatorId: indicator.id,
          code: indicator.code,
          attributeId: indicator.attributeId,
          calculationMode: indicator.calculationMode,
          criterionIds: criterionIdsByIndicatorId.get(indicator.id) ?? [],
        })),
        criteria: criteria.map((criterion) => ({
          id: criterion.id,
          levels: levelsByCriterionId.get(criterion.id) ?? [],
        })),
        scoresByCriterionId,
        threshold,
      });

      const nextTeacherComment =
        command.teacherComment === undefined ? record.teacherComment : command.teacherComment;

      const updatedRecord = await this.deps.studentRecordRepository.update(record.id, {
        status: nextStatus,
        notEvaluatedReason: null,
        notEvaluatedDetail: null,
        teacherComment: nextTeacherComment,
        updatedBy: command.actorId,
      });

      if (!updatedRecord) {
        throw new StudentRecordNotFoundError(measurement.id, command.studentId);
      }

      await this.deps.auditLogger.log({
        action: record.status !== nextStatus ? 'STATE_CHANGE' : 'UPDATE',
        entity: 'StudentRecord',
        entityId: record.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: {
          status: record.status,
          scoredCriteria: existingScores.length,
        },
        after: {
          status: nextStatus,
          scoredCriteria: allScores.length,
        },
      });

      return buildStudentRecordDto({
        record: updatedRecord,
        scores: allScores,
        indicatorResults,
        threshold,
      });
    });
  }
}
