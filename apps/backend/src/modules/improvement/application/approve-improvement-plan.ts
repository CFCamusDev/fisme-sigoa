import { improvementPlanSchema, type ImprovementPlanDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { ImprovementPlanRepository } from '../domain/ports/improvement-plan-repository.js';
import { toImprovementPlanDto } from './improvement-plan-dto.js';

export interface ApproveImprovementPlanDependencies {
  readonly repository: ImprovementPlanRepository;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

export interface ApproveImprovementPlanCommand {
  readonly resolutionId: string;
  readonly actorId: string;
}

/**
 * Aprueba el Plan de Mejora vinculado a una resolución `IMPROVEMENT_PLAN` y todas sus acciones
 * (RF-065, RN-093, RS-020). Se ejecuta dentro de la transacción de la aprobación de la resolución;
 * si no hay plan vinculado o ya está aprobado, no hace nada (D6).
 */
export class ApproveImprovementPlanUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: ApproveImprovementPlanDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: ApproveImprovementPlanCommand): Promise<ImprovementPlanDto | null> {
    return this.deps.unitOfWork.run(async () => {
      const plan = await this.deps.repository.findByResolutionIdForUpdate(command.resolutionId);
      if (!plan || plan.status === 'APPROVED') {
        return null;
      }

      const before = toImprovementPlanDto(plan.snapshot());
      const now = this.clock();
      const approved = plan.approve({ now });
      const updated = await this.deps.repository.approvePlanAndActions(approved);
      if (!updated) {
        return null;
      }

      const after = improvementPlanSchema.parse(toImprovementPlanDto(approved.snapshot()));

      await this.deps.auditLogger.log({
        action: 'STATE_CHANGE',
        entity: 'ImprovementPlan',
        entityId: after.id,
        actor: command.actorId,
        before,
        after,
      });

      for (const actionId of approved.snapshot().actionIds) {
        await this.deps.auditLogger.log({
          action: 'STATE_CHANGE',
          entity: 'ImprovementAction',
          entityId: actionId,
          actor: command.actorId,
          before: { status: 'IDENTIFIED' },
          after: { status: 'APPROVED' },
        });
      }

      return after;
    });
  }
}
