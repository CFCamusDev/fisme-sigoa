import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { InstrumentCourseOfferingNotFoundError } from '../domain/errors/instrument-errors.js';
import {
  CourseMeasurementNotFoundError,
  MeasurementNotEditableError,
  StudentRecordNotFoundError,
} from '../domain/errors/measurement-errors.js';
import { normalizeNotEvaluated } from '../domain/policies/not-evaluated.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { CriterionScoreRepository } from '../domain/ports/criterion-score-repository.js';
import type { InstrumentCourseReader } from '../domain/ports/instrument-course-reader.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import type { MeasurementThresholdReader } from '../domain/ports/measurement-threshold-reader.js';
import type { StudentRecordRepository } from '../domain/ports/student-record-repository.js';
import type {
  MarkNotEvaluatedCommand,
  MarkNotEvaluatedResult,
} from './mark-not-evaluated.types.js';
import { buildStudentRecordDto } from './student-record-dto.js';

export interface MarkNotEvaluatedDependencies {
  readonly permissionChecker: MeasurementPermissionChecker;
  readonly courseMeasurementRepository: CourseMeasurementRepository;
  readonly studentRecordRepository: StudentRecordRepository;
  readonly criterionScoreRepository: CriterionScoreRepository;
  readonly courseReader: InstrumentCourseReader;
  readonly thresholdReader: MeasurementThresholdReader;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

/**
 * Marca el registro de un estudiante como «No evaluado» con motivo obligatorio,
 * elimina puntajes previos en la misma transacción y audita el cambio (RF-058, RN-077, RS-053).
 */
export class MarkNotEvaluatedUseCase {
  constructor(private readonly deps: MarkNotEvaluatedDependencies) {}

  async execute(command: MarkNotEvaluatedCommand): Promise<MarkNotEvaluatedResult> {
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

      const normalized = normalizeNotEvaluated({
        reason: command.reason,
        detail: command.detail,
      });

      const offering = await this.deps.courseReader.findCourseOffering(
        measurement.courseOfferingId,
      );
      if (!offering) {
        throw new InstrumentCourseOfferingNotFoundError(measurement.courseOfferingId);
      }

      const threshold = await this.deps.thresholdReader.resolve(offering.semesterCode);

      await this.deps.criterionScoreRepository.deleteAllByRecord(record.id);

      const nextTeacherComment =
        command.teacherComment === undefined ? record.teacherComment : command.teacherComment;

      const updatedRecord = await this.deps.studentRecordRepository.update(record.id, {
        status: 'NOT_EVALUATED',
        notEvaluatedReason: normalized.reason,
        notEvaluatedDetail: normalized.detail,
        teacherComment: nextTeacherComment,
        updatedBy: command.actorId,
      });

      if (!updatedRecord) {
        throw new StudentRecordNotFoundError(measurement.id, command.studentId);
      }

      const isStateChange = record.status !== 'NOT_EVALUATED';
      await this.deps.auditLogger.log({
        action: isStateChange ? 'STATE_CHANGE' : 'UPDATE',
        entity: 'StudentRecord',
        entityId: record.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: isStateChange
          ? { status: record.status }
          : { status: record.status, reason: record.notEvaluatedReason },
        after: {
          status: 'NOT_EVALUATED',
          reason: normalized.reason,
        },
      });

      return buildStudentRecordDto({
        record: updatedRecord,
        scores: [],
        indicatorResults: [],
        threshold,
      });
    });
  }
}
