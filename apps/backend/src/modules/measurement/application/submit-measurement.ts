import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  CourseMeasurementNotFoundError,
  MeasurementIncompleteError,
} from '../domain/errors/measurement-errors.js';
import { resolveDisabledRecord } from '../domain/policies/disabled-student-record.js';
import {
  assertCanSubmit,
  findIncompleteRecords,
} from '../domain/policies/measurement-transitions.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { CriterionScoreRepository } from '../domain/ports/criterion-score-repository.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import type { MeasurementRosterReader } from '../domain/ports/measurement-roster-reader.js';
import type { StudentRecordRepository } from '../domain/ports/student-record-repository.js';
import { buildMeasurementTransitionDto } from './measurement-transition-dto.js';
import type {
  SubmitMeasurementCommand,
  SubmitMeasurementResult,
} from './submit-measurement.types.js';

export interface SubmitMeasurementDependencies {
  readonly permissionChecker: MeasurementPermissionChecker;
  readonly courseMeasurementRepository: CourseMeasurementRepository;
  readonly studentRecordRepository: StudentRecordRepository;
  readonly criterionScoreRepository: CriterionScoreRepository;
  readonly rosterReader: MeasurementRosterReader;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Envía la medición a revisión cuando todos los estudiantes tienen puntaje o «No evaluado»
 * con motivo; si faltan, indica cuáles (RF-059, CA1, LS 5.11, RS-020).
 */
export class SubmitMeasurementUseCase {
  constructor(private readonly deps: SubmitMeasurementDependencies) {}

  async execute(command: SubmitMeasurementCommand): Promise<SubmitMeasurementResult> {
    return this.deps.unitOfWork.run(async () => {
      const measurement = await this.deps.courseMeasurementRepository.findByIdForUpdate(
        command.measurementId,
      );

      await this.deps.permissionChecker.assertAllowedOnResource({
        actorId: command.actorId,
        permission: 'medicion.enviar',
        resource: {
          type: 'COURSE_OFFERING',
          id: measurement?.courseOfferingId ?? command.measurementId,
        },
      });

      if (!measurement) {
        throw new CourseMeasurementNotFoundError(command.measurementId);
      }

      assertCanSubmit(measurement.status);

      const [records, enrollments] = await Promise.all([
        this.deps.studentRecordRepository.listByMeasurement(measurement.id),
        this.deps.rosterReader.listEnrollments(measurement.courseOfferingId),
      ]);

      const enrollmentByStudentId = new Map(
        enrollments.map((enrollment) => [enrollment.studentId, enrollment.enrollmentStatus]),
      );

      const effectiveRecords = [];
      for (const record of records) {
        const reconciled = resolveDisabledRecord(
          record,
          enrollmentByStudentId.get(record.studentId),
        );
        if (reconciled === record) {
          effectiveRecords.push(record);
          continue;
        }

        await this.deps.criterionScoreRepository.deleteAllByRecord(record.id);
        const updatedRecord = await this.deps.studentRecordRepository.update(record.id, {
          status: reconciled.status,
          notEvaluatedReason: reconciled.notEvaluatedReason,
          notEvaluatedDetail: reconciled.notEvaluatedDetail,
          teacherComment: record.teacherComment,
          updatedBy: command.actorId,
        });
        await this.deps.auditLogger.log({
          action: 'UPDATE',
          entity: 'StudentRecord',
          entityId: record.id,
          actor: command.actorId,
          ip: command.ip ?? undefined,
          before: {
            status: record.status,
            notEvaluatedReason: record.notEvaluatedReason,
          },
          after: {
            status: reconciled.status,
            notEvaluatedReason: reconciled.notEvaluatedReason,
          },
        });
        effectiveRecords.push(updatedRecord ?? reconciled);
      }

      const incomplete = findIncompleteRecords(effectiveRecords);
      if (incomplete.length > 0) {
        const summaries = await this.deps.rosterReader.listStudentSummaries(
          incomplete.map((record) => record.studentId),
        );
        const byId = new Map(summaries.map((student) => [student.id, student]));
        throw new MeasurementIncompleteError(
          incomplete.map((record) => {
            const student = byId.get(record.studentId);
            return {
              code: student?.code ?? record.studentId,
              fullName: student?.fullName ?? record.studentId,
            };
          }),
        );
      }

      const updated = await this.deps.courseMeasurementRepository.transition({
        id: measurement.id,
        from: 'IN_PROGRESS',
        to: 'SENT',
        actorId: command.actorId,
        observations: null,
        submittedAt: (this.deps.clock ?? (() => new Date()))(),
      });

      await this.deps.auditLogger.log({
        action: 'STATE_CHANGE',
        entity: 'CourseMeasurement',
        entityId: measurement.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: { status: measurement.status },
        after: { status: updated.status },
      });

      return buildMeasurementTransitionDto(updated);
    });
  }
}
