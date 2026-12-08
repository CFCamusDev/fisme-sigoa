import { instrumentTransitionResponseSchema } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  InstrumentNotFoundError,
  InvalidInstrumentTransitionError,
} from '../domain/errors/instrument-errors.js';
import { assertInstrumentTransition } from '../domain/policies/instrument-transitions.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import type {
  ApproveInstrumentCommand,
  ApproveInstrumentResult,
} from './approve-instrument.types.js';

export interface ApproveInstrumentDependencies {
  readonly instrumentRepository: InstrumentRepository;
  readonly courseMeasurementRepository: CourseMeasurementRepository;
  readonly permissionChecker: InstrumentPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

/**
 * Aprueba un instrumento En aprobación, bloquea su contenido y marca como Obsoletas
 * las versiones aprobadas previas del mismo curso y título en la misma transacción (RF-057, CA2, RS-020).
 */
export class ApproveInstrumentUseCase {
  constructor(private readonly deps: ApproveInstrumentDependencies) {}

  async execute(command: ApproveInstrumentCommand): Promise<ApproveInstrumentResult> {
    return this.deps.unitOfWork.run(async () => {
      await this.deps.permissionChecker.assertAllowed({
        actorId: command.actorId,
        permission: 'instrumento.aprobar',
        scope: 'GLOBAL',
      });

      const instrument = await this.deps.instrumentRepository.findByIdForUpdate(
        command.instrumentId,
      );
      if (!instrument) {
        throw new InstrumentNotFoundError(command.instrumentId);
      }

      assertInstrumentTransition(instrument.status, 'APPROVED');

      const updated = await this.deps.instrumentRepository.transitionStatus({
        id: instrument.id,
        from: instrument.status,
        to: 'APPROVED',
        updatedBy: command.actorId,
      });

      if (!updated) {
        throw new InvalidInstrumentTransitionError(instrument.status, 'APPROVED');
      }

      await this.deps.auditLogger.log({
        action: 'STATE_CHANGE',
        entity: 'Instrument',
        entityId: instrument.id,
        before: { status: instrument.status },
        after: { status: updated.status },
        actor: command.actorId,
      });

      if (instrument.courseOfferingId !== null) {
        const siblings = await this.deps.instrumentRepository.listApprovedSiblings({
          courseOfferingId: instrument.courseOfferingId,
          title: instrument.title,
          excludeId: instrument.id,
        });

        for (const sibling of siblings) {
          const hasMeasurement =
            await this.deps.courseMeasurementRepository.hasMeasurementForInstrument(sibling.id);
          if (hasMeasurement) {
            continue;
          }

          const obsoleted = await this.deps.instrumentRepository.transitionStatus({
            id: sibling.id,
            from: 'APPROVED',
            to: 'OBSOLETE',
            updatedBy: command.actorId,
          });
          if (obsoleted) {
            await this.deps.auditLogger.log({
              action: 'STATE_CHANGE',
              entity: 'Instrument',
              entityId: sibling.id,
              before: { status: sibling.status },
              after: { status: obsoleted.status },
              actor: command.actorId,
            });
          }
        }
      }

      return instrumentTransitionResponseSchema.parse({
        id: updated.id,
        status: updated.status,
        version: updated.version,
        updatedAt: updated.updatedAt.toISOString(),
        observation: null,
      });
    });
  }
}
