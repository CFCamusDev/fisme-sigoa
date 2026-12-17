import type { ImprovementPlanStatusDto, ListImprovementPlansResponseDto } from '@sigoa/shared';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import type { ImprovementPlanRepository } from '../domain/ports/improvement-plan-repository.js';
import { toImprovementPlanDto } from './improvement-plan-dto.js';

export interface ListImprovementPlansCommand {
  readonly page: number;
  readonly pageSize: number;
  readonly year?: number | undefined;
  readonly status?: ImprovementPlanStatusDto | undefined;
  readonly actorId: string;
  readonly meta?: { method?: string; route?: string } | undefined;
}

export interface ListImprovementPlansDependencies {
  readonly permissionChecker: ImprovementPermissionChecker;
  readonly repository: ImprovementPlanRepository;
}

/** Lista paginada de planes de mejora (RF-065). Consulta de solo lectura: no audita. */
export class ListImprovementPlansUseCase {
  constructor(private readonly deps: ListImprovementPlansDependencies) {}

  async execute(command: ListImprovementPlansCommand): Promise<ListImprovementPlansResponseDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'plan_mejora.ver',
      scope: 'GLOBAL',
      ...(command.meta ? { meta: command.meta } : {}),
    });

    const page = await this.deps.repository.list({
      page: command.page,
      pageSize: command.pageSize,
      year: command.year,
      status: command.status,
    });

    return {
      items: page.items.map((item) => toImprovementPlanDto(item.plan, item.actionCount)),
      total: page.total,
      page: command.page,
      pageSize: command.pageSize,
    };
  }
}
