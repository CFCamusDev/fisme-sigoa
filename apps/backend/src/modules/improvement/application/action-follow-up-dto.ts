import type { ActionFollowUpDto } from '@sigoa/shared';
import type { ActionFollowUpProps } from '../domain/entities/action-follow-up.js';

/** DTO de un seguimiento de acción de mejora: nunca se devuelve la fila de Prisma (AGENTS 4.2). */
export function toActionFollowUpDto(props: ActionFollowUpProps): ActionFollowUpDto {
  return {
    id: props.id,
    actionId: props.actionId,
    progressPercent: props.progressPercent,
    comment: props.comment,
    evidences: props.evidences.map((evidence) => ({
      url: evidence.url,
      description: evidence.description,
    })),
    createdBy: props.createdBy,
    createdAt: props.createdAt.toISOString(),
  };
}
