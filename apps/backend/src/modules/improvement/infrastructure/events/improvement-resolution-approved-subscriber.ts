import type { ApproveImprovementPlanUseCase } from '../../application/approve-improvement-plan.js';

/** Forma estructural del evento `ResolutionApproved`; `improvement` no importa el módulo `resolutions`. */
export interface ImprovementResolutionApprovedEvent {
  readonly resolutionId: string;
  readonly type: string;
  readonly catalogVersionId: string | null;
  readonly approvedBy: string;
}

/**
 * Suscriptor de `ResolutionApproved` (HU-065, D6): cuando se aprueba una resolución de tipo
 * `IMPROVEMENT_PLAN`, aprueba el plan vinculado y sus acciones dentro de la misma transacción.
 */
export function createImprovementResolutionApprovedSubscriber(
  useCase: Pick<ApproveImprovementPlanUseCase, 'execute'>,
): (event: ImprovementResolutionApprovedEvent) => Promise<void> {
  return async (event) => {
    if (event.type !== 'IMPROVEMENT_PLAN') {
      return;
    }
    await useCase.execute({
      resolutionId: event.resolutionId,
      actorId: event.approvedBy,
    });
  };
}
