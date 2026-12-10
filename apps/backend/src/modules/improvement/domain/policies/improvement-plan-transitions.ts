import { InvalidImprovementPlanTransitionError } from '../errors/improvement-errors.js';

export type ImprovementPlanStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'APPROVED';

/** Transiciones permitidas en el ciclo de vida del Plan de Mejora (RF-065, sistema.md). */
export const IMPROVEMENT_PLAN_TRANSITIONS: Readonly<
  Record<ImprovementPlanStatus, readonly ImprovementPlanStatus[]>
> = {
  DRAFT: ['PENDING_APPROVAL'],
  PENDING_APPROVAL: ['APPROVED'],
  APPROVED: [],
};

/** Indica si una transición de estado del plan de mejora está permitida. */
export function canTransitionImprovementPlan(
  from: ImprovementPlanStatus,
  to: ImprovementPlanStatus,
): boolean {
  return IMPROVEMENT_PLAN_TRANSITIONS[from].includes(to);
}

/** Exige que la transición de estado del plan de mejora sea válida. */
export function assertImprovementPlanTransition(
  from: ImprovementPlanStatus,
  to: ImprovementPlanStatus,
): void {
  if (!canTransitionImprovementPlan(from, to)) {
    throw new InvalidImprovementPlanTransitionError(from, to);
  }
}
