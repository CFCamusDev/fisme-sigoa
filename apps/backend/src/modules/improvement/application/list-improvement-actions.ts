import type { ImprovementActionRepository } from '../domain/ports/improvement-action-repository.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import { toImprovementActionDto } from './improvement-action-dto.js';
import type {
  ListImprovementActionsCommand,
  ListImprovementActionsResult,
} from './list-improvement-actions.types.js';

export interface ListImprovementActionsDependencies {
  readonly permissionChecker: ImprovementPermissionChecker;
  readonly repository: ImprovementActionRepository;
}

/** Lista paginada de acciones de mejora (RF-064). Consulta de solo lectura: no audita. */
export class ListImprovementActionsUseCase {
  constructor(private readonly deps: ListImprovementActionsDependencies) {}

  async execute(command: ListImprovementActionsCommand): Promise<ListImprovementActionsResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'accion_mejora.ver',
      scope: 'GLOBAL',
      ...(command.meta ? { meta: command.meta } : {}),
    });

    const page = await this.deps.repository.list({
      page: command.page,
      pageSize: command.pageSize,
      status: command.status,
      attributeResultId: command.attributeResultId,
      withoutPlan: command.withoutPlan,
    });
    return {
      items: page.items.map((item) => toImprovementActionDto(item)),
      total: page.total,
      page: command.page,
      pageSize: command.pageSize,
    };
  }
}
