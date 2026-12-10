import { randomUUID } from 'node:crypto';
import { actionFollowUpSchema } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { ActionFollowUp } from '../domain/entities/action-follow-up.js';
import {
  ImprovementActionNotFoundError,
  ImprovementActionNotInProgressError,
} from '../domain/errors/improvement-errors.js';
import type { ActionFollowUpRepository } from '../domain/ports/action-follow-up-repository.js';
import type { ImprovementActionRepository } from '../domain/ports/improvement-action-repository.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import { IMPROVEMENT_ACTION_RESOURCE_TYPE } from '../domain/ports/improvement-permission-checker.js';
import { toActionFollowUpDto } from './action-follow-up-dto.js';
import type {
  RegisterActionFollowUpCommand,
  RegisterActionFollowUpResult,
} from './register-action-follow-up.types.js';

export interface RegisterActionFollowUpDependencies {
  readonly permissionChecker: ImprovementPermissionChecker;
  readonly repository: ImprovementActionRepository;
  readonly followUpRepository: ActionFollowUpRepository;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly idGenerator?: () => string;
  readonly clock?: () => Date;
}

/**
 * Registra un seguimiento (avance, comentario y evidencias) de una acción En ejecución (RF-066,
 * CA2). Exige `accion_mejora.avanzar`: Propio (el responsable) o Global (Comité) (CA3, RS-002). La
 * acción se bloquea con `FOR SHARE` para que no deje de estar En ejecución mientras se inserta el
 * seguimiento (RS-020). El seguimiento es inmutable (RN-007).
 */
export class RegisterActionFollowUpUseCase {
  private readonly idGenerator: () => string;

  private readonly clock: () => Date;

  constructor(private readonly deps: RegisterActionFollowUpDependencies) {
    this.idGenerator = deps.idGenerator ?? randomUUID;
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: RegisterActionFollowUpCommand): Promise<RegisterActionFollowUpResult> {
    // Fuera de la transacción: el rechazo se audita (ACCESS_DENIED) y no debe revertirse.
    await this.deps.permissionChecker.assertAllowedOnResource({
      actorId: command.actorId,
      permission: 'accion_mejora.avanzar',
      resource: { type: IMPROVEMENT_ACTION_RESOURCE_TYPE, id: command.actionId },
      ...(command.meta ? { meta: command.meta } : {}),
    });

    return this.deps.unitOfWork.run(async () => {
      const action = await this.deps.repository.findByIdForShare(command.actionId);
      if (!action) {
        throw new ImprovementActionNotFoundError();
      }
      if (action.status !== 'IN_PROGRESS') {
        throw new ImprovementActionNotInProgressError();
      }

      const followUp = ActionFollowUp.register({
        id: this.idGenerator(),
        actionId: command.actionId,
        progressPercent: command.progressPercent,
        comment: command.comment,
        evidences: command.evidences,
        createdBy: command.actorId,
        now: this.clock(),
      });
      await this.deps.followUpRepository.create(followUp);

      // Se valida el DTO antes de confirmar: un fallo de serialización no puede ocurrir tras el commit.
      const dto = actionFollowUpSchema.parse(toActionFollowUpDto(followUp.toProps()));
      await this.deps.auditLogger.log({
        action: 'CREATE',
        entity: 'ActionFollowUp',
        entityId: dto.id,
        actor: command.actorId,
        ip: command.ip,
        before: null,
        after: dto,
      });

      return dto;
    });
  }
}
