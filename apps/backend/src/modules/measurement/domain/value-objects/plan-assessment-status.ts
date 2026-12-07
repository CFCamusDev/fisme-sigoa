import type { PlanAssessmentStatus } from '../entities/plan-assessment.js';
import {
  PlanAssessmentAlreadyApprovedError,
  PlanAssessmentExecutionFrozenError,
  PlanAssessmentNotEditableError,
} from '../errors/plan-assessment-errors.js';

export const PLAN_ASSESSMENT_STATUSES: readonly PlanAssessmentStatus[] = [
  'DRAFT',
  'APPROVED',
  'CLOSED',
] as const;

const ALLOWED_TRANSITIONS: Readonly<Record<PlanAssessmentStatus, readonly PlanAssessmentStatus[]>> =
  {
    DRAFT: ['APPROVED'],
    APPROVED: ['CLOSED'],
    CLOSED: [],
  };

/** Verifica si una transición de estado del Plan Assessment está permitida (LS 5.9). */
export function canTransition(from: PlanAssessmentStatus, to: PlanAssessmentStatus): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

/** Exige que el Plan Assessment esté en borrador para permitir editar sus filas (CA3). */
export function assertPlanAssessmentEditable(status: PlanAssessmentStatus): void {
  if (status !== 'DRAFT') {
    throw new PlanAssessmentNotEditableError(status);
  }
}

/** Exige que el Plan Assessment esté en borrador para aprobarlo (evita doble aprobación). */
export function assertPlanAssessmentApprovable(status: PlanAssessmentStatus): void {
  if (status !== 'DRAFT') {
    throw new PlanAssessmentAlreadyApprovedError(status);
  }
}

/** Rechaza operaciones de escritura cuando la ejecución P622 está cerrada o anulada (RS-003). */
export function assertPlanAssessmentExecutionEditable(executionId: string, status: string): void {
  if (status === 'CLOSED' || status === 'VOIDED') {
    throw new PlanAssessmentExecutionFrozenError(executionId, status);
  }
}
