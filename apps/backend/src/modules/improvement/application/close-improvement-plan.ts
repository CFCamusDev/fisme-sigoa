import { improvementPlanSchema } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  ImprovementPlanNotClosableError,
  ImprovementPlanNotFoundError,
  InvalidImprovementPlanTransitionError,
} from '../domain/errors/improvement-errors.js';
import { isImprovementPlanClosable } from '../domain/policies/improvement-plan-transitions.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import type { ImprovementPlanRepository } from '../domain/ports/improvement-plan-repository.js';
import type {
  CloseImprovementPlanCommand,
  CloseImprovementPlanResult,
} from './close-improvement-plan.types.js';
import { toImprovementPlanDto } from './improvement-plan-dto.js';

export interface CloseImprovementPlanDependencies {
  readonly permissionChecker: ImprovementPermissionChecker;
  readonly repository: ImprovementPlanRepository;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Cierra un Plan de Mejora En seguimiento cuando todas sus acciones están Evaluadas (LS 5.12,
 * RF-065, RF-067, RS-020). Bloquea el plan, valida las acciones y actualiza de forma condicional en
 * una sola transacción junto con la auditoría.
 */
export class CloseImprovementPlanUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: CloseImprovementPlanDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: CloseImprovementPlanCommand): Promise<CloseImprovementPlanResult> {
    return this.deps.unitOfWork.run(async () => {
      await this.deps.permissionChecker.assertAllowed({
        actorId: command.actorId,
        permission: 'plan_mejora.editar',
        scope: 'GLOBAL',
        ...(command.meta ? { meta: command.meta } : {}),
      });

      const plan = await this.deps.repository.findByIdForUpdate(command.planId);
      if (!plan) {
        throw new ImprovementPlanNotFoundError();
      }

      const before = toImprovementPlanDto(plan.snapshot());
      const next = plan.close({ now: this.clock() });

      const actionStatuses = await this.deps.repository.listActionStatuses(plan.id);
      if (!isImprovementPlanClosable(plan.status, actionStatuses)) {
        const pendingCount = actionStatuses.filter((status) => status !== 'EVALUATED').length;
        throw new ImprovementPlanNotClosableError(pendingCount);
      }

      const updated = await this.deps.repository.closeFollowUp(next);
      if (!updated) {
        throw new InvalidImprovementPlanTransitionError(plan.status, 'CLOSED');
      }

      const after = improvementPlanSchema.parse(toImprovementPlanDto(next.snapshot()));

      await this.deps.auditLogger.log({
        action: 'STATE_CHANGE',
        entity: 'ImprovementPlan',
        entityId: after.id,
        actor: command.actorId,
        ip: command.ip,
        before,
        after,
      });

      return after;
    });
  }
}
