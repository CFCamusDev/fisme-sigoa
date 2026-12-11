import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { permissionsQueryOptions } from '@/features/authorization';
import { useAuth } from '@/hooks/use-auth';
import { PROFILE_LABELS } from '../content/milestones';
import { ROLE_TOURS } from '../content/role-tours';
import { buildRoleTour } from '../lib/build-role-tour';
import { resolveTourProfiles } from '../lib/resolve-tour-profiles';
import { isTourSeen, isTourSkipped, markTourSeen } from '../lib/tour-storage';
import { startTour as runTour } from '../lib/tour-runner';

export interface UseTourResult {
  /** Los permisos ya se resolvieron y el tour puede construirse. */
  readonly isReady: boolean;
  /** Inicia el tour aunque ya se haya visto («Ver tour»). */
  readonly startTour: () => void;
  /** Inicia el tour solo si el usuario nunca lo vio. */
  readonly startIfFirstVisit: () => void;
}

export function useTour(): UseTourResult {
  const { user } = useAuth();
  const router = useRouter();
  const userId = user?.id ?? '';
  const permissions = useQuery({
    ...permissionsQueryOptions(userId),
    enabled: Boolean(userId),
  });
  const grants = permissions.data?.permissions;
  const isReady = Boolean(userId) && grants !== undefined;

  const run = useCallback(() => {
    const safeGrants = grants ?? [];
    const { primary, secondary } = resolveTourProfiles(safeGrants);
    const { steps } = buildRoleTour({
      tours: ROLE_TOURS,
      profile: primary,
      ...(secondary ? { secondary } : {}),
      grants: safeGrants,
    });
    runTour(steps, {
      eyebrow: PROFILE_LABELS[primary],
      onNavigate: (href) => router.history.push(href),
    });
  }, [grants, router]);

  const startTour = useCallback(() => {
    if (!isReady) {
      return;
    }
    run();
  }, [isReady, run]);

  const startIfFirstVisit = useCallback(() => {
    if (!isReady || !userId || isTourSkipped() || isTourSeen(userId)) {
      return;
    }
    markTourSeen(userId);
    run();
  }, [isReady, userId, run]);

  return { isReady, startTour, startIfFirstVisit };
}
