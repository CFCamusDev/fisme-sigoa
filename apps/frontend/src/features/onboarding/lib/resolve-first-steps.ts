import type {
  MyPermissionGrant,
  OnboardingMilestoneDto,
  OnboardingMilestoneKey,
} from '@sigoa/shared';
import { isPermissionGranted } from '@/hooks/use-permission';
import { getFirstStepsForProfile } from '../content/first-steps';
import type { TourProfile } from '../content/types';
import { getGoToLabel } from './nav-title';

export interface FirstStepRow {
  readonly key: OnboardingMilestoneKey;
  readonly label: string;
  readonly done: boolean;
  readonly count?: number;
  /** Destino de la acción; null si el usuario no tiene el permiso (sin enlace). */
  readonly href: string | null;
  readonly goToLabel: string | null;
}

export interface FirstStepsGroup {
  readonly profile: TourProfile;
  readonly rows: readonly FirstStepRow[];
}

export interface FirstStepsSummary {
  readonly groups: readonly FirstStepsGroup[];
  readonly total: number;
  readonly done: number;
}

/**
 * Filas de «Primeros pasos» del perfil del usuario con los datos reales. Solo se dibujan los
 * hitos que el servidor devolvió (él decide qué puede ver el actor, D2-1); el enlace aparece solo
 * si el usuario tiene el permiso. Función pura.
 */
export function resolveFirstSteps(params: {
  readonly profile: TourProfile;
  readonly secondary?: 'TEACHER' | null | undefined;
  readonly milestones: readonly OnboardingMilestoneDto[];
  readonly grants: readonly MyPermissionGrant[];
}): FirstStepsSummary {
  const byKey = new Map(params.milestones.map((milestone) => [milestone.key, milestone]));
  const profiles: TourProfile[] = [params.profile];
  if (params.secondary && params.secondary !== params.profile) {
    profiles.push(params.secondary);
  }

  const groups: FirstStepsGroup[] = [];
  for (const profile of profiles) {
    const rows: FirstStepRow[] = [];
    for (const entry of getFirstStepsForProfile(profile)) {
      const milestone = byKey.get(entry.key);
      if (!milestone) {
        continue;
      }
      const canOpen =
        entry.href !== undefined &&
        (!entry.requires ||
          isPermissionGranted(params.grants, entry.requires.permission, entry.requires.scope));
      rows.push({
        key: entry.key,
        label: entry.label,
        done: milestone.done,
        ...(milestone.count !== undefined ? { count: milestone.count } : {}),
        href: canOpen ? (entry.href ?? null) : null,
        goToLabel: canOpen && entry.href ? getGoToLabel(entry.href) : null,
      });
    }
    if (rows.length > 0) {
      groups.push({ profile, rows });
    }
  }

  const all = groups.flatMap((group) => group.rows);
  return { groups, total: all.length, done: all.filter((row) => row.done).length };
}
