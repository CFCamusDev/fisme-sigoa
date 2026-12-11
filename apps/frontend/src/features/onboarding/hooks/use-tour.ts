import { useCallback } from 'react';
import { NAV_GROUPS } from '@/components/layout/nav-items';
import { useNavGroups } from '@/components/layout/use-nav-groups';
import { useAuth } from '@/hooks/use-auth';
import { buildTourSteps } from '../lib/tour-steps';
import { isTourSeen, isTourSkipped, markTourSeen } from '../lib/tour-storage';
import { startTour as runTour } from '../lib/tour-runner';

export interface UseTourResult {
  /** Los permisos del menú ya se resolvieron y el tour puede construirse. */
  readonly isReady: boolean;
  /** Inicia el tour aunque ya se haya visto («Ver tour»). */
  readonly startTour: () => void;
  /** Inicia el tour solo si el usuario nunca lo vio. */
  readonly startIfFirstVisit: () => void;
}

export function useTour(): UseTourResult {
  const { user } = useAuth();
  const resolvedGroups = useNavGroups(NAV_GROUPS);
  const isReady = Boolean(user) && !resolvedGroups.some((entry) => entry.isLoading);
  const userId = user?.id ?? '';

  const buildSteps = useCallback(
    () =>
      buildTourSteps(
        resolvedGroups.map(({ group, items }) => ({
          id: group.id,
          title: group.title,
          itemTitles: items.map((item) => item.title),
        })),
      ),
    [resolvedGroups],
  );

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
