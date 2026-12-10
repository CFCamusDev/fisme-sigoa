import { improvementActionDetailSchema } from '@sigoa/shared';
import { ImprovementActionNotFoundError } from '../domain/errors/improvement-errors.js';
import type { ActionImpactEvaluationRepository } from '../domain/ports/action-impact-evaluation-repository.js';
import type { ActionReportRepository } from '../domain/ports/action-report-repository.js';
import type { ActionFollowUpRepository } from '../domain/ports/action-follow-up-repository.js';
import type { ImprovementActionRepository } from '../domain/ports/improvement-action-repository.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import { IMPROVEMENT_ACTION_RESOURCE_TYPE } from '../domain/ports/improvement-permission-checker.js';
import { toActionImpactEvaluationDto } from './action-impact-evaluation-dto.js';
import { toActionReportDto } from './action-report-dto.js';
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
  readonly reportRepository: ActionReportRepository;
  readonly evaluationRepository: ActionImpactEvaluationRepository;
}

/**
 * Consulta una acción de mejora con su historial de seguimiento, informe y evaluación del impacto (RF-066 CA2, RF-067). Exige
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
    const report = await this.deps.reportRepository.findByAction(query.actionId);
    const evaluation = await this.deps.evaluationRepository.findByAction(query.actionId);

    return improvementActionDetailSchema.parse({
      ...toImprovementActionDto(action.toProps()),
      followUps: followUps.map((followUp) => toActionFollowUpDto(followUp)),
      report: report ? toActionReportDto(report) : null,
      impactEvaluation: evaluation ? toActionImpactEvaluationDto(evaluation) : null,
    });
  }
}
