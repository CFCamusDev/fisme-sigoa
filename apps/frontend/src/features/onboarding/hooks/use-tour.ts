import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { permissionsQueryOptions } from '@/features/authorization';
import { useAuth } from '@/hooks/use-auth';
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
  const userId = user?.id ?? '';
  const permissions = useQuery({
    ...permissionsQueryOptions(userId),
    enabled: Boolean(userId),
  });
  const grants = permissions.data?.permissions;
  const isReady = Boolean(userId) && grants !== undefined;

  const buildSteps = useCallback(() => {
    const safeGrants = grants ?? [];
    const { primary, secondary } = resolveTourProfiles(safeGrants);
    return buildRoleTour({
      tours: ROLE_TOURS,
      profile: primary,
      ...(secondary ? { secondary } : {}),
      grants: safeGrants,
    }).steps;
  }, [grants]);

  const startTour = useCallback(() => {
    if (!isReady) {
      return;
    }
    runTour(buildSteps());
  }, [isReady, buildSteps]);

  const startIfFirstVisit = useCallback(() => {
    if (!isReady || !userId || isTourSkipped() || isTourSeen(userId)) {
      return;
    }
    markTourSeen(userId);
    runTour(buildSteps());
  }, [isReady, userId, buildSteps]);

  return { isReady, startTour, startIfFirstVisit };
}
