import { initiateMeasurementResponseSchema } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  InstrumentCourseOfferingNotFoundError,
  InstrumentNotFoundError,
} from '../domain/errors/instrument-errors.js';
import {
  CourseHasNoEnrolledStudentsError,
  InstrumentNotMeasurableError,
  InvalidMeasurementScoringError,
  MeasurementInstrumentMismatchError,
  MeasurementInstrumentNotApprovedError,
} from '../domain/errors/measurement-errors.js';
import { calculateIndicatorResults } from '../domain/policies/measurement-scoring.js';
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
import type {
  InitiateMeasurementCommand,
  InitiateMeasurementResult,
} from './initiate-measurement.types.js';

export interface InitiateMeasurementDependencies {
  readonly permissionChecker: MeasurementPermissionChecker;
  readonly courseReader: InstrumentCourseReader;
  readonly instrumentRepository: InstrumentRepository;
  readonly criterionRepository: InstrumentCriterionRepository;
  readonly levelRepository: CriterionLevelRepository;
  readonly indicatorRepository: IndicatorRepository;
  readonly indicatorCriterionRepository: IndicatorCriterionRepository;
  readonly rosterReader: MeasurementRosterReader;
  readonly courseMeasurementRepository: CourseMeasurementRepository;
  readonly studentRecordRepository: StudentRecordRepository;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

/**
 * Inicia (o reanuda de forma idempotente) la medición de un curso con un instrumento aprobado,
 * cargando a todos los matriculados en estado PENDING (RF-058, RN-076, RS-002, RS-020).
 */
export class InitiateMeasurementUseCase {
  constructor(private readonly deps: InitiateMeasurementDependencies) {}

  async execute(command: InitiateMeasurementCommand): Promise<InitiateMeasurementResult> {
    await this.deps.permissionChecker.assertAllowedOnResource({
      actorId: command.actorId,
      permission: 'medicion.registrar',
      resource: { type: 'COURSE_OFFERING', id: command.courseOfferingId },
    });

    return this.deps.unitOfWork.run(async () => {
      const offering = await this.deps.courseReader.findCourseOffering(command.courseOfferingId);
      if (!offering) {
        throw new InstrumentCourseOfferingNotFoundError(command.courseOfferingId);
      }

      const instrument = await this.deps.instrumentRepository.findById(command.instrumentId);
      if (!instrument) {
        throw new InstrumentNotFoundError(command.instrumentId);
      }

      if (instrument.courseOfferingId !== offering.id) {
        throw new MeasurementInstrumentMismatchError(instrument.id, offering.id);
      }

      if (instrument.status !== 'APPROVED') {
        throw new MeasurementInstrumentNotApprovedError(instrument.id);
      }

      await this.assertInstrumentIsMeasurable(instrument.id);

      const enrollments = await this.deps.rosterReader.listEnrollments(offering.id);
      if (enrollments.length === 0) {
        throw new CourseHasNoEnrolledStudentsError(offering.id);
      }

      const { measurement, created } = await this.deps.courseMeasurementRepository.createIfAbsent({
        courseOfferingId: offering.id,
        instrumentId: instrument.id,
        actorId: command.actorId,
      });

      const studentIds = enrollments.map((enrollment) => enrollment.studentId);
      const disabledStudentIds = enrollments
        .filter((enrollment) => enrollment.enrollmentStatus === 'DISABLED')
        .map((enrollment) => enrollment.studentId);
      const studentsLoaded = await this.deps.studentRecordRepository.createMissing({
        measurementId: measurement.id,
        studentIds,
        ...(disabledStudentIds.length > 0 ? { disabledStudentIds } : {}),
        actorId: command.actorId,
      });

      const records = await this.deps.studentRecordRepository.listByMeasurement(measurement.id);
      const studentsTotal = records.length;

      if (created) {
        await this.deps.auditLogger.log({
          action: 'CREATE',
          entity: 'CourseMeasurement',
          entityId: measurement.id,
          actor: command.actorId,
          ip: command.ip ?? undefined,
          before: null,
          after: {
            instrumentId: measurement.instrumentId,
            studentsLoaded,
          },
        });
      } else if (studentsLoaded > 0) {
        await this.deps.auditLogger.log({
          action: 'UPDATE',
          entity: 'CourseMeasurement',
          entityId: measurement.id,
          actor: command.actorId,
          ip: command.ip ?? undefined,
          before: { studentsTotal: studentsTotal - studentsLoaded },
          after: { studentsTotal },
        });
      }

      return initiateMeasurementResponseSchema.parse({
        measurement: {
          id: measurement.id,
          courseOfferingId: measurement.courseOfferingId,
          instrumentId: measurement.instrumentId,
          status: measurement.status,
          createdAt: measurement.createdAt.toISOString(),
        },
        created,
        studentsLoaded,
        studentsTotal,
      });
    });
  }

  private async assertInstrumentIsMeasurable(instrumentId: string): Promise<void> {
    const [criteria, levels, indicators, links] = await Promise.all([
      this.deps.criterionRepository.listByInstrument(instrumentId),
      this.deps.levelRepository.listByInstrument(instrumentId),
      this.deps.indicatorRepository.listByInstrument(instrumentId),
      this.deps.indicatorCriterionRepository.listByInstrument(instrumentId),
    ]);

    if (indicators.length === 0) {
      throw new InstrumentNotMeasurableError(
        'El instrumento debe tener al menos un indicador con puntaje medible.',
      );
    }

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

    try {
      calculateIndicatorResults({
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
        scoresByCriterionId: {},
        threshold: 0,
      });
    } catch (error) {
      if (error instanceof InvalidMeasurementScoringError) {
        throw new InstrumentNotMeasurableError(error.message);
      }
      throw error;
    }
  }
}
