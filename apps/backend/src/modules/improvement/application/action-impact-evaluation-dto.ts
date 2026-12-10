import type { ActionImpactEvaluationDto } from '@sigoa/shared';
import type { ActionImpactEvaluationProps } from '../domain/entities/action-impact-evaluation.js';

/** DTO de la evaluación del impacto: nunca se devuelve la fila de Prisma (AGENTS 4.2). */
export function toActionImpactEvaluationDto(
  props: ActionImpactEvaluationProps,
): ActionImpactEvaluationDto {
  return {
    id: props.id,
    actionId: props.actionId,
    assessment: props.assessment,
    createdBy: props.createdBy,
    createdAt: props.createdAt.toISOString(),
  };
}
