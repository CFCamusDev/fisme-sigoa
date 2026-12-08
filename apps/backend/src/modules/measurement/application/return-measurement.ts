import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { CourseMeasurementNotFoundError } from '../domain/errors/measurement-errors.js';
import {
  assertCanReturn,
  normalizeReturnObservations,
} from '../domain/policies/measurement-transitions.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import { buildMeasurementTransitionDto } from './measurement-transition-dto.js';
import type {
  ReturnMeasurementCommand,
  ReturnMeasurementResult,
} from './return-measurement.types.js';

export interface ReturnMeasurementDependencies {
  readonly permissionChecker: MeasurementPermissionChecker;
  readonly courseMeasurementRepository: CourseMeasurementRepository;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

/**
 * Devuelve una medición enviada con observaciones obligatorias; vuelve a «En registro»
 * (RF-059, CA2, LS 5.11, RS-020).
 */
export class ReturnMeasurementUseCase {
  constructor(private readonly deps: ReturnMeasurementDependencies) {}

  async execute(command: ReturnMeasurementCommand): Promise<ReturnMeasurementResult> {
    return this.deps.unitOfWork.run(async () => {
      await this.deps.permissionChecker.assertAllowed({
        actorId: command.actorId,
        permission: 'medicion.devolver',
        scope: 'GLOBAL',
      });

      const observations = normalizeReturnObservations(command.observations);

      const measurement = await this.deps.courseMeasurementRepository.findByIdForUpdate(
        command.measurementId,
      );
      if (!measurement) {
        throw new CourseMeasurementNotFoundError(command.measurementId);
      }

      assertCanReturn(measurement.status);

      const updated = await this.deps.courseMeasurementRepository.transition({
        id: measurement.id,
        from: 'SENT',
        to: 'IN_PROGRESS',
        actorId: command.actorId,
        observations,
      });

      await this.deps.auditLogger.log({
        action: 'STATE_CHANGE',
        entity: 'CourseMeasurement',
        entityId: measurement.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: { status: measurement.status },
        after: { status: updated.status, observations },
      });

      return buildMeasurementTransitionDto(updated);
    });
  }
}
