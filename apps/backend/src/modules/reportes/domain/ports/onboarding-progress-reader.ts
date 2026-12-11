import type { OnboardingMilestoneKey } from '@sigoa/shared';

export interface OnboardingProgressCountParams {
  /** Solo las claves que el actor puede ver: el lector no consulta las demás. */
  readonly keys: readonly OnboardingMilestoneKey[];
  readonly actorId: string;
  /** `AAAA-MM-DD` en la zona del programa. */
  readonly today: string;
  readonly year: number;
}

export interface OnboardingProgressReader {
  /**
   * Cantidad por clave solicitada (solo conteos, sin datos personales). Una clave que no aplica al
   * actor (`MY_ACTIONS_PENDING` sin acciones propias) se omite del resultado.
   */
  count(
    params: OnboardingProgressCountParams,
  ): Promise<ReadonlyMap<OnboardingMilestoneKey, number>>;
}
