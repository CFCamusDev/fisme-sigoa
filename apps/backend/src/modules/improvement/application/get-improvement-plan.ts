import type { ImprovementPlanDetailDto } from '@sigoa/shared';
import { ImprovementPlanNotFoundError } from '../domain/errors/improvement-errors.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import type { ImprovementPlanRepository } from '../domain/ports/improvement-plan-repository.js';
import { toImprovementPlanDetailDto } from './improvement-plan-dto.js';

export interface GetImprovementPlanCommand {
  readonly planId: string;
  readonly actorId: string;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export interface GetImprovementPlanDependencies {
  readonly permissionChecker: ImprovementPermissionChecker;
  readonly repository: ImprovementPlanRepository;
}

/** Obtiene el detalle de un plan de mejora con sus acciones (RF-065). Consulta de solo lectura. */
export class GetImprovementPlanUseCase {
  constructor(private readonly deps: GetImprovementPlanDependencies) {}

  async execute(command: GetImprovementPlanCommand): Promise<ImprovementPlanDetailDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'plan_mejora.ver',
      scope: 'GLOBAL',
      ...(command.meta ? { meta: command.meta } : {}),
    });

    const detail = await this.deps.repository.findDetailById(command.planId);
    if (!detail) {
      throw new ImprovementPlanNotFoundError();
    }

    return toImprovementPlanDetailDto(detail);
  }
}
