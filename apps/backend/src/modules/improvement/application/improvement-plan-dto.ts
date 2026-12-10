import type { ImprovementPlanDetailDto, ImprovementPlanDto } from '@sigoa/shared';
import type { ImprovementPlanProps } from '../domain/entities/improvement-plan.js';
import { isImprovementPlanClosable } from '../domain/policies/improvement-plan-transitions.js';
import type { ImprovementPlanDetail } from '../domain/ports/improvement-plan-repository.js';
import { toImprovementActionDto } from './improvement-action-dto.js';

/** DTO de un plan de mejora: nunca se devuelve la fila de Prisma (AGENTS 4.2). */
export function toImprovementPlanDto(
  props: ImprovementPlanProps,
  actionCount = props.actionIds.length,
): ImprovementPlanDto {
  return {
    id: props.id,
    programId: props.programId,
    year: props.year,
    status: props.status,
    resolutionId: props.resolutionId,
    submittedAt: props.submittedAt ? props.submittedAt.toISOString() : null,
    approvedAt: props.approvedAt ? props.approvedAt.toISOString() : null,
    actionCount,
    createdAt: props.createdAt.toISOString(),
  };
}

export function toImprovementPlanDetailDto(
  detail: ImprovementPlanDetail,
): ImprovementPlanDetailDto {
  return {
    ...toImprovementPlanDto(detail.plan, detail.actions.length),
    actions: detail.actions.map((action) => toImprovementActionDto(action)),
    canClose: isImprovementPlanClosable(
      detail.plan.status,
      detail.actions.map((action) => action.status),
    ),
  };
}
