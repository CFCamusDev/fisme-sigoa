import type { ActionReportDto } from '@sigoa/shared';
import type { ActionReportProps } from '../domain/entities/action-report.js';

/** DTO del informe de una acción de mejora: nunca se devuelve la fila de Prisma (AGENTS 4.2). */
export function toActionReportDto(props: ActionReportProps): ActionReportDto {
  return {
    id: props.id,
    actionId: props.actionId,
    summary: props.summary,
    results: props.results,
    evidences: props.evidences.map((evidence) => ({
      url: evidence.url,
      description: evidence.description,
    })),
    createdBy: props.createdBy,
    createdAt: props.createdAt.toISOString(),
  };
}
