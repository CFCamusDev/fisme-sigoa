import { improvementActionDetailSchema } from '@sigoa/shared';
import { ImprovementActionNotFoundError } from '../domain/errors/improvement-errors.js';
import type { ActionFollowUpRepository } from '../domain/ports/action-follow-up-repository.js';
import type { ImprovementActionRepository } from '../domain/ports/improvement-action-repository.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import { IMPROVEMENT_ACTION_RESOURCE_TYPE } from '../domain/ports/improvement-permission-checker.js';
import { toActionFollowUpDto } from './action-follow-up-dto.js';
import { toImprovementActionDto } from './improvement-action-dto.js';
import type {
  GetImprovementActionQuery,
  GetImprovementActionResult,
} from './get-improvement-action.types.js';

export interface GetImprovementActionDependencies {
  readonly permissionChecker: ImprovementPermissionChecker;
  readonly repository: ImprovementActionRepository;
  readonly followUpRepository: ActionFollowUpRepository;
}

/**
 * Consulta una acción de mejora con su historial de seguimiento (RF-066, CA2). Exige
 * `accion_mejora.ver`: Propio (el responsable) o Global (Comité, Dirección) (RS-002).
 */
export class GetImprovementActionUseCase {
  constructor(private readonly deps: GetImprovementActionDependencies) {}

  async execute(query: GetImprovementActionQuery): Promise<GetImprovementActionResult> {
    await this.deps.permissionChecker.assertAllowedOnResource({
      actorId: query.actorId,
      permission: 'accion_mejora.ver',
      resource: { type: IMPROVEMENT_ACTION_RESOURCE_TYPE, id: query.actionId },
      ...(query.meta ? { meta: query.meta } : {}),
    });

    const action = await this.deps.repository.findById(query.actionId);
    if (!action) {
      throw new ImprovementActionNotFoundError();
    }
    const followUps = await this.deps.followUpRepository.listByAction(query.actionId);

    return improvementActionDetailSchema.parse({
      ...toImprovementActionDto(action.toProps()),
      followUps: followUps.map((followUp) => toActionFollowUpDto(followUp)),
    });
  }
}
