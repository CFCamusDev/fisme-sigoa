import type { StudyPlan } from '../entities/study-plan.js';
import type { StudyPlanStatus } from '../entities/study-plan-status.js';
import { StudyPlanAlreadyExistsError } from '../errors/study-plan-already-exists-error.js';

export interface ResolveRegistrationStatusInput {
  readonly makeCurrent: boolean;
  readonly existing: readonly StudyPlan[];
}

export interface ResolveRegistrationStatusResult {
  readonly status: StudyPlanStatus;
  readonly demote: StudyPlan | null;
}

export interface PlanPromotionInput {
  readonly target: StudyPlan;
  readonly existing: readonly StudyPlan[];
}

export interface PlanPromotionResult {
  readonly promote: StudyPlan | null;
  readonly demote: StudyPlan | null;
}

export interface AssertUniquePlanInput {
  readonly curriculumNumber: number;
  readonly version: number;
  readonly existing: readonly StudyPlan[];
}

/**
 * Determina el estado inicial de un nuevo plan de estudios y qué plan vigente
 * debe pasar a histórico. El primer plan de un programa siempre queda vigente.
 */
export function resolveRegistrationStatus(
  input: ResolveRegistrationStatusInput,
): ResolveRegistrationStatusResult {
  if (input.existing.length === 0) {
    return { status: 'CURRENT', demote: null };
  }

  if (!input.makeCurrent) {
    return { status: 'HISTORICAL', demote: null };
  }

  const currentPlan = input.existing.find((plan) => plan.status === 'CURRENT') ?? null;

  return {
    status: 'CURRENT',
    demote: currentPlan,
  };
}

/**
 * Calcula las transiciones necesarias para marcar un plan como vigente.
 * Si el plan objetivo ya es vigente, no produce cambios (idempotente).
 */
export function planPromotion(input: PlanPromotionInput): PlanPromotionResult {
  if (input.target.status === 'CURRENT') {
    return { promote: null, demote: null };
  }

  const currentPlan =
    input.existing.find((plan) => plan.status === 'CURRENT' && plan.id !== input.target.id) ?? null;

  return {
    promote: input.target,
    demote: currentPlan,
  };
}

/**
 * Verifica que no exista otro plan en el programa con el mismo número de currículo y versión.
 */
export function assertUniquePlan(input: AssertUniquePlanInput): void {
  const duplicate = input.existing.find(
    (plan) => plan.curriculumNumber === input.curriculumNumber && plan.version === input.version,
  );

  if (duplicate) {
    throw new StudyPlanAlreadyExistsError(input.curriculumNumber, input.version);
  }
}
