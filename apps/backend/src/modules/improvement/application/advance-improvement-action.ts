import { improvementActionSchema, improvementPlanSchema } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  ImprovementActionNotFoundError,
  InvalidImprovementActionTransitionError,
} from '../domain/errors/improvement-errors.js';
import type { ImprovementActionRepository } from '../domain/ports/improvement-action-repository.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import { IMPROVEMENT_ACTION_RESOURCE_TYPE } from '../domain/ports/improvement-permission-checker.js';
import type { ImprovementPlanRepository } from '../domain/ports/improvement-plan-repository.js';
import { toImprovementActionDto } from './improvement-action-dto.js';
import { toImprovementPlanDto } from './improvement-plan-dto.js';
import type {
  AdvanceImprovementActionCommand,
  AdvanceImprovementActionResult,
} from './advance-improvement-action.types.js';

export interface AdvanceImprovementActionDependencies {
  readonly permissionChecker: ImprovementPermissionChecker;
  readonly repository: ImprovementActionRepository;
  readonly planRepository: ImprovementPlanRepository;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Pasa una acción de mejora de Aprobada a En ejecución y registra la fecha (RF-066, CA1). Exige
 * `accion_mejora.avanzar`: Propio (el actor es el responsable) o Global (Comité) (CA3, RS-002). La
 * acción se bloquea y se actualiza de forma condicional en la misma transacción, de modo que de N
 * inicios simultáneos solo uno gana y el resto recibe un conflicto (RS-020). Al iniciarse la primera
 * acción del plan, este pasa a En seguimiento (LS 5.12, INC-1).
 */
export class AdvanceImprovementActionUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: AdvanceImprovementActionDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: AdvanceImprovementActionCommand): Promise<AdvanceImprovementActionResult> {
    // Fuera de la transacción: el rechazo se audita (ACCESS_DENIED) y no debe revertirse.
    await this.deps.permissionChecker.assertAllowedOnResource({
      actorId: command.actorId,
      permission: 'accion_mejora.avanzar',
      resource: { type: IMPROVEMENT_ACTION_RESOURCE_TYPE, id: command.actionId },
      ...(command.meta ? { meta: command.meta } : {}),
    });

    return this.deps.unitOfWork.run(async () => {
      const action = await this.deps.repository.findByIdForUpdate(command.actionId);
      if (!action) {
        throw new ImprovementActionNotFoundError();
      }

      const before = toImprovementActionDto(action.toProps());
      const started = action.start({ now: this.clock() });
      const updated = await this.deps.repository.markStarted(started);
      if (!updated) {
        throw new InvalidImprovementActionTransitionError(action.status, 'IN_PROGRESS');
      }

      // Se valida el DTO antes de confirmar: un fallo de serialización no puede ocurrir tras el commit.
      const after = improvementActionSchema.parse(toImprovementActionDto(started.toProps()));
      await this.deps.auditLogger.log({
        action: 'STATE_CHANGE',
        entity: 'ImprovementAction',
        entityId: after.id,
        actor: command.actorId,
        ip: command.ip,
        before,
        after,
      });

      await this.startPlanFollowUp(started.planId, command);
      return after;
    });
  }

  /** INC-1: el plan Aprobado pasa a En seguimiento con su primera acción iniciada. */
  private async startPlanFollowUp(
    planId: string | null,
    command: AdvanceImprovementActionCommand,
  ): Promise<void> {
    if (planId === null) {
      return;
    }
    // Orden de bloqueo: acción y luego plan, siempre el mismo (evita interbloqueos).
    const plan = await this.deps.planRepository.findByIdForUpdate(planId);
    if (!plan || plan.status !== 'APPROVED') {
      return;
    }
    const before = toImprovementPlanDto(plan.snapshot());
    const followed = plan.startFollowUp({ now: this.clock() });
    if (!(await this.deps.planRepository.markFollowUpStarted(followed))) {
      return;
    }
    const after = improvementPlanSchema.parse(toImprovementPlanDto(followed.snapshot()));
    await this.deps.auditLogger.log({
      action: 'STATE_CHANGE',
      entity: 'ImprovementPlan',
      entityId: after.id,
      actor: command.actorId,
      ip: command.ip,
      before,
      after,
    });
  }
}
