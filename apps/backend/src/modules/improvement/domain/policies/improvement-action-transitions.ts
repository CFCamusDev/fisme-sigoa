import { InvalidImprovementActionTransitionError } from '../errors/improvement-errors.js';

export type ImprovementActionStatus =
  'IDENTIFIED' | 'APPROVED' | 'IN_PROGRESS' | 'IMPLEMENTED' | 'EVALUATED';

/**
 * Transiciones de la acción de mejora (sistema.md 5.13, RS-020).
 * `IDENTIFIED → APPROVED` la hace el sistema al aprobarse el plan (HU-065) y
 * `APPROVED → IN_PROGRESS` la hace el responsable (HU-066). `IN_PROGRESS → IMPLEMENTED` exige el
 * informe con evidencia (responsable) e `IMPLEMENTED → EVALUATED` la evaluación del impacto del
 * Comité (HU-067).
 */
export const IMPROVEMENT_ACTION_TRANSITIONS: Readonly<
  Record<ImprovementActionStatus, readonly ImprovementActionStatus[]>
> = {
  IDENTIFIED: ['APPROVED'],
  APPROVED: ['IN_PROGRESS'],
  IN_PROGRESS: ['IMPLEMENTED'],
  IMPLEMENTED: ['EVALUATED'],
  EVALUATED: [],
};

/** Indica si una transición de estado de la acción de mejora está permitida. */
export function canTransitionImprovementAction(
  from: ImprovementActionStatus,
  to: ImprovementActionStatus,
): boolean {
  return IMPROVEMENT_ACTION_TRANSITIONS[from].includes(to);
}

/** Exige que la transición de estado de la acción de mejora sea válida. */
export function assertImprovementActionTransition(
  from: ImprovementActionStatus,
  to: ImprovementActionStatus,
): void {
  if (!canTransitionImprovementAction(from, to)) {
    throw new InvalidImprovementActionTransitionError(from, to);
  }
}
