import type { ImprovementActionDto } from '@sigoa/shared';
import type { ImprovementActionProps } from '../domain/entities/improvement-action.js';

/** DTO de una acción de mejora: nunca se devuelve la fila de Prisma (AGENTS 4.2). */
export function toImprovementActionDto(props: ImprovementActionProps): ImprovementActionDto {
  if (props.status !== 'IDENTIFIED') {
    throw new Error('Estado de acción aún no soportado en el DTO.');
  }
  return {
    id: props.id,
    code: props.code,
    year: props.year,
    sequence: props.sequence,
    sourceType: props.source.type,
    attributeResultId:
      props.source.type === 'ATTRIBUTE_RESULT' ? props.source.attributeResultId : null,
    minutesId: props.source.type === 'MINUTES' ? props.source.minutesId : null,
    name: props.name,
    description: props.description,
    attributeIds: [...props.attributeIds],
    objectiveIds: [...props.objectiveIds],
    deadline: props.deadline.toISOString().slice(0, 10),
    resources: props.resources,
    goals: props.goals,
    responsibleMemberId: props.responsibleMemberId,
    status: props.status,
    createdAt: props.createdAt.toISOString(),
  };
}
