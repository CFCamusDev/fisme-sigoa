import { instrumentTransitionResponseSchema } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  InstrumentNotFoundError,
  InvalidInstrumentTransitionError,
} from '../domain/errors/instrument-errors.js';
import {
  assertInstrumentTransition,
  planObservation,
} from '../domain/policies/instrument-transitions.js';
import type { InstrumentObservationRepository } from '../domain/ports/instrument-observation-repository.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import type {
  ObserveInstrumentCommand,
  ObserveInstrumentResult,
} from './observe-instrument.types.js';

export interface ObserveInstrumentDependencies {
  readonly instrumentRepository: InstrumentRepository;
  readonly observationRepository: InstrumentObservationRepository;
  readonly permissionChecker: InstrumentPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
}

/**
 * Observa un instrumento En aprobación con comentario obligatorio, lo devuelve al docente
 * como Observado y audita la transición en la misma transacción (RF-057, CA1, RS-020).
 */
export class ObserveInstrumentUseCase {
  constructor(private readonly deps: ObserveInstrumentDependencies) {}

  async execute(command: ObserveInstrumentCommand): Promise<ObserveInstrumentResult> {
    return this.deps.unitOfWork.run(async () => {
      await this.deps.permissionChecker.assertAllowed({
        actorId: command.actorId,
        permission: 'instrumento.observar',
        scope: 'GLOBAL',
      });

      const instrument = await this.deps.instrumentRepository.findByIdForUpdate(
        command.instrumentId,
      );
      if (!instrument) {
        throw new InstrumentNotFoundError(command.instrumentId);
      }

      assertInstrumentTransition(instrument.status, 'RETURNED');
      const normalizedComment = planObservation(command.comment);

      const updated = await this.deps.instrumentRepository.transitionStatus({
        id: instrument.id,
        from: instrument.status,
        to: 'RETURNED',
        updatedBy: command.actorId,
      });

      if (!updated) {
        throw new InvalidInstrumentTransitionError(instrument.status, 'RETURNED');
      }

      const observation = await this.deps.observationRepository.create({
        instrumentId: instrument.id,
        comment: normalizedComment,
        observedBy: command.actorId,
      });

      await this.deps.auditLogger.log({
        action: 'STATE_CHANGE',
        entity: 'Instrument',
        entityId: instrument.id,
        before: { status: instrument.status },
        after: { status: updated.status, observationId: observation.id },
        actor: command.actorId,
      });

      return instrumentTransitionResponseSchema.parse({
        id: updated.id,
        status: updated.status,
        version: updated.version,
        updatedAt: updated.updatedAt.toISOString(),
        observation: {
          id: observation.id,
          comment: observation.comment,
          observedAt: observation.createdAt.toISOString(),
        },
      });
    });
  }
}
