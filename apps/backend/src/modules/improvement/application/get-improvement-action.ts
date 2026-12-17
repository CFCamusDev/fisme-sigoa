import { improvementActionDetailSchema } from '@sigoa/shared';
import { ImprovementActionNotFoundError } from '../domain/errors/improvement-errors.js';
import type { ActionImpactEvaluationRepository } from '../domain/ports/action-impact-evaluation-repository.js';
import type { ActionReportRepository } from '../domain/ports/action-report-repository.js';
import type { ActionFollowUpRepository } from '../domain/ports/action-follow-up-repository.js';
import type { ImprovementActionLabelReader } from '../domain/ports/improvement-action-label-reader.js';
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
  readonly labelReader: ImprovementActionLabelReader;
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
    const actionProps = action.toProps();
    const [followUps, report, evaluation, labels] = await Promise.all([
      this.deps.followUpRepository.listByAction(query.actionId),
      this.deps.reportRepository.findByAction(query.actionId),
      this.deps.evaluationRepository.findByAction(query.actionId),
      this.deps.labelReader.resolve(actionProps),
    ]);

    return improvementActionDetailSchema.parse({
      ...toImprovementActionDto(actionProps),
      responsible: labels.responsible,
      objectives: [...labels.objectives],
      attributes: [...labels.attributes],
      source: labels.source,
      followUps: followUps.map((followUp) => toActionFollowUpDto(followUp)),
      report: report ? toActionReportDto(report) : null,
      impactEvaluation: evaluation ? toActionImpactEvaluationDto(evaluation) : null,
    });
  }
}
