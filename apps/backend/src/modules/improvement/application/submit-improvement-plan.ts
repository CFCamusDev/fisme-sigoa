import { improvementPlanSchema } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  ImprovementPlanNotFoundError,
  ImprovementPlanResolutionNotEligibleError,
  InvalidImprovementPlanTransitionError,
} from '../domain/errors/improvement-errors.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import type { ImprovementPlanRepository } from '../domain/ports/improvement-plan-repository.js';
import type { ImprovementResolutionReader } from '../domain/ports/improvement-resolution-reader.js';
import { toImprovementPlanDto } from './improvement-plan-dto.js';
import type {
  SubmitImprovementPlanCommand,
  SubmitImprovementPlanResult,
} from './submit-improvement-plan.types.js';

export interface SubmitImprovementPlanDependencies {
  readonly permissionChecker: ImprovementPermissionChecker;
  readonly repository: ImprovementPlanRepository;
  readonly resolutionReader: ImprovementResolutionReader;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Envía a aprobación un Plan de Mejora en Borrador (RF-065, RS-020): bloquea la resolución con
 * `FOR SHARE` para evitar carreras con la aprobación, verifica que sea `IMPROVEMENT_PLAN` en estado
 * `REGISTERED`, transiciona el plan a `PENDING_APPROVAL` y registra la auditoría en la misma transacción.
 */
export class SubmitImprovementPlanForApprovalUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: SubmitImprovementPlanDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: SubmitImprovementPlanCommand): Promise<SubmitImprovementPlanResult> {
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

      const resolution = await this.deps.resolutionReader.findByIdForShare(command.resolutionId);
      if (
        !resolution ||
        resolution.type !== 'IMPROVEMENT_PLAN' ||
        resolution.status !== 'REGISTERED'
      ) {
        throw new ImprovementPlanResolutionNotEligibleError();
      }

      const before = toImprovementPlanDto(plan.snapshot());
      const next = plan.submitForApproval({
        resolutionId: command.resolutionId,
        now: this.clock(),
      });

      const updated = await this.deps.repository.submitForApproval(next);
      if (!updated) {
        throw new InvalidImprovementPlanTransitionError(plan.status, 'PENDING_APPROVAL');
      }

      const after = improvementPlanSchema.parse(toImprovementPlanDto(next.snapshot()));

      await this.deps.auditLogger.log({
        action: 'IMPROVEMENT_PLAN_SUBMITTED',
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
