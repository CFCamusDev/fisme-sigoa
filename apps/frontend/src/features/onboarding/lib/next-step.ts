import type {
  MyPermissionGrant,
  OnboardingMilestoneDto,
  OnboardingMilestoneKey,
} from '@sigoa/shared';
import type { TourProfile } from '../content/types';
import { resolveFirstSteps, type FirstStepRow } from './resolve-first-steps';

/** Colas de trabajo del Presidente: instrumentos por aprobar y mediciones por revisar. */
const QUEUE_KEYS: readonly OnboardingMilestoneKey[] = [
  'INSTRUMENTS_PENDING',
  'MEASUREMENTS_PENDING',
];

export interface NextStep {
  /** Primer hito pendiente del perfil con enlace permitido; null si no hay. */
  readonly next: FirstStepRow | null;
  /** Colas con trabajo pendiente (cantidad mayor que cero), sin repetir el siguiente paso. */
  readonly queues: readonly FirstStepRow[];
  /** No queda nada por hacer. */
  readonly upToDate: boolean;
}

/**
 * Resuelve «¿Qué debo hacer ahora?» (HU-095, CA6): el primer hito pendiente con enlace permitido
 * y, para quien aprueba o revisa, las colas con trabajo. Función pura: sin DOM ni red.
 */
export function resolveNextStep(params: {
  readonly profile: TourProfile;
  readonly secondary?: 'TEACHER' | null | undefined;
  readonly grants: readonly MyPermissionGrant[];
  readonly milestones: readonly OnboardingMilestoneDto[];
}): NextStep {
  const { groups } = resolveFirstSteps(params);
  const rows = groups.flatMap((group) => group.rows);

  const next = rows.find((row) => !row.done && row.href !== null) ?? null;
  const queues = rows.filter(
    (row) =>
      QUEUE_KEYS.includes(row.key) &&
      (row.count ?? 0) > 0 &&
      row.href !== null &&
      row.key !== next?.key,
  );

  return { next, queues, upToDate: next === null && queues.length === 0 };
}
