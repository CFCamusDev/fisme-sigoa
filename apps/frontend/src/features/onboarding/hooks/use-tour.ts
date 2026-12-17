import { useCallback, useMemo, useReducer } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { permissionsQueryOptions } from '@/features/authorization';
import { useAuth } from '@/hooks/use-auth';
import { PROFILE_LABELS } from '../content/milestones';
import { ROLE_TOURS } from '../content/role-tours';
import type { TourProfile } from '../content/types';
import { buildRoleTour, type MilestoneProgress } from '../lib/build-role-tour';
import { resolveTourProfiles } from '../lib/resolve-tour-profiles';
import {
  getTourSeenStatus,
  isTourSkipped,
  markTourSeen,
  type TourSeenStatus,
} from '../lib/tour-storage';
import { startTour as runTour } from '../lib/tour-runner';
import { useOnboardingProgress } from './use-onboarding-progress';

export interface UseTourResult {
  /** Los permisos y el avance (con éxito o con error) ya se resolvieron: el tour puede construirse. */
  readonly isReady: boolean;
  /** Perfil principal del usuario (null mientras no cargan sus permisos). */
  readonly profile: TourProfile | null;
  /** Perfil de Docente adicional, si el usuario también lo es. */
  readonly secondaryProfile: 'TEACHER' | null;
  /** Qué versión del tour del perfil principal vio el usuario. */
  readonly seenStatus: TourSeenStatus;
  /** Inicia el tour aunque ya se haya visto («Ver tour»); por defecto el del perfil principal. */
  readonly startTour: (profile?: TourProfile) => void;
  /** Inicia el tour solo si el usuario nunca lo vio. */
  readonly startIfFirstVisit: () => void;
}

export function useTour(): UseTourResult {
  const { user } = useAuth();
  const router = useRouter();
  const [, refreshSeen] = useReducer((count: number) => count + 1, 0);
  const userId = user?.id ?? '';
  const permissions = useQuery({
    ...permissionsQueryOptions(userId),
    enabled: Boolean(userId),
  });
  const progressQuery = useOnboardingProgress();
  const grants = permissions.data?.permissions;
  // El avance real alimenta los chips «Antes necesitas»; si la consulta falla, el tour sale sin chips.
  const progressSettled = progressQuery.isSuccess || progressQuery.isError;
  const isReady = Boolean(userId) && grants !== undefined && progressSettled;
  const milestones = progressQuery.data?.milestones;
  const progress = useMemo<MilestoneProgress | undefined>(
    () =>
      milestones
        ? new Map(milestones.map((entry) => [entry.key, entry.done ? 'DONE' : 'PENDING'] as const))
        : undefined,
    [milestones],
  );
  const resolved = grants ? resolveTourProfiles(grants) : null;
  const profile = resolved?.primary ?? null;
  const secondaryProfile = resolved?.secondary ?? null;
  const seenStatus: TourSeenStatus =
    userId && profile ? getTourSeenStatus(userId, profile, true) : 'never';

  const run = useCallback(
    (tourProfile: TourProfile) => {
      const safeGrants = grants ?? [];
      const { primary, secondary } = resolveTourProfiles(safeGrants);
      const { steps } = buildRoleTour({
        tours: ROLE_TOURS,
        profile: tourProfile,
        ...(tourProfile === primary && secondary ? { secondary } : {}),
        grants: safeGrants,
        ...(progress ? { progress } : {}),
      });
      markTourSeen(userId, tourProfile);
      refreshSeen();
      runTour(steps, {
        eyebrow: PROFILE_LABELS[tourProfile],
        onNavigate: (href) => router.history.push(href),
        currentPath: () => router.state.location.pathname,
      });
    },
    [grants, progress, router, userId],
  );

  const startTour = useCallback(
    (tourProfile?: TourProfile) => {
      if (!isReady || !profile) {
        return;
      }
      run(tourProfile ?? profile);
    },
    [isReady, profile, run],
  );

  const startIfFirstVisit = useCallback(() => {
    if (!isReady || !userId || !profile || isTourSkipped()) {
      return;
    }
    if (getTourSeenStatus(userId, profile, true) !== 'never') {
      return;
    }
    run(profile);
  }, [isReady, userId, profile, run]);

  return { isReady, profile, secondaryProfile, seenStatus, startTour, startIfFirstVisit };
}
