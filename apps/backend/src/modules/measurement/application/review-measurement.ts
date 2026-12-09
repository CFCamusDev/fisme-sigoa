import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { InstrumentCourseOfferingNotFoundError } from '../domain/errors/instrument-errors.js';
import { CourseMeasurementNotFoundError } from '../domain/errors/measurement-errors.js';
import {
  assertCanReview,
  buildParametersSnapshot,
} from '../domain/policies/measurement-transitions.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { InstrumentCourseReader } from '../domain/ports/instrument-course-reader.js';
import type { MeasurementParametersReader } from '../domain/ports/measurement-parameters-reader.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import type { Annex11ResultsGenerator } from './annex-11-results-generator.js';
import { buildMeasurementTransitionDto } from './measurement-transition-dto.js';
import type {
  ReviewMeasurementCommand,
  ReviewMeasurementResult,
} from './review-measurement.types.js';

export interface ReviewMeasurementDependencies {
  readonly permissionChecker: MeasurementPermissionChecker;
  readonly courseMeasurementRepository: CourseMeasurementRepository;
  readonly courseReader: InstrumentCourseReader;
  readonly parametersReader: MeasurementParametersReader;
  readonly annexGenerator: Pick<Annex11ResultsGenerator, 'generateForReviewed'>;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Marca la medición enviada como Revisada y guarda el snapshot de los parámetros vigentes del
 * semestre; un cambio posterior de parámetros no la altera (RF-059, CA3, RS-054, RS-020). En la
 * misma transacción genera los resultados del Anexo 11 con ese snapshot (RN-077, RN-078): si falla,
 * la revisión completa se revierte y la medición sigue Enviada.
 */
export class ReviewMeasurementUseCase {
  constructor(private readonly deps: ReviewMeasurementDependencies) {}

  async execute(command: ReviewMeasurementCommand): Promise<ReviewMeasurementResult> {
    return this.deps.unitOfWork.run(async () => {
      await this.deps.permissionChecker.assertAllowed({
        actorId: command.actorId,
        permission: 'medicion.revisar',
        scope: 'GLOBAL',
      });

      const measurement = await this.deps.courseMeasurementRepository.findByIdForUpdate(
        command.measurementId,
      );
      if (!measurement) {
        throw new CourseMeasurementNotFoundError(command.measurementId);
      }

      assertCanReview(measurement.status);

      const offering = await this.deps.courseReader.findCourseOffering(
        measurement.courseOfferingId,
      );
      if (!offering) {
        throw new InstrumentCourseOfferingNotFoundError(measurement.courseOfferingId);
      }

      const parametersUsed = buildParametersSnapshot(
        await this.deps.parametersReader.resolveAll(offering.semesterCode),
      );

      const updated = await this.deps.courseMeasurementRepository.transition({
        id: measurement.id,
        from: 'SENT',
        to: 'REVIEWED',
        actorId: command.actorId,
        parametersUsed,
        reviewedAt: (this.deps.clock ?? (() => new Date()))(),
      });

      // Falla rápida: sin resultados del Anexo 11 no hay revisión (se revierte toda la transacción).
      await this.deps.annexGenerator.generateForReviewed({
        measurement: updated,
        actorId: command.actorId,
        ip: command.ip ?? undefined,
      });

      await this.deps.auditLogger.log({
        action: 'STATE_CHANGE',
        entity: 'CourseMeasurement',
        entityId: measurement.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: { status: measurement.status },
        after: { status: updated.status, parametersSnapshot: true },
      });

      return buildMeasurementTransitionDto(updated);
    });
  }
}
