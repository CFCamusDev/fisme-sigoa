import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { permissionsQueryOptions } from '@/features/authorization';
import { useAuth } from '@/hooks/use-auth';
import type { FlowTour } from '../content/types';
import { getFlowToursForScreen } from '../lib/flow-tours-for-screen';
import { resolveTourProfiles } from '../lib/resolve-tour-profiles';
import { toFlowSteps } from '../lib/to-flow-steps';
import { startTour as runTour } from '../lib/tour-runner';

export interface UseFlowToursResult {
  readonly tours: readonly FlowTour[];
  readonly isReady: boolean;
  readonly startFlow: (tour: FlowTour) => void;
}

/**
 * Recorridos de flujo de una pantalla («Cómo funciona», HU-095, CA7). Usa el mismo punto de entrada
 * del tour (`startTour`): mientras haya un recorrido abierto, las llamadas adicionales se ignoran.
 */
export function useFlowTours(screen: string): UseFlowToursResult {
  const { user } = useAuth();
  const router = useRouter();
  const userId = user?.id ?? '';
  const permissions = useQuery({ ...permissionsQueryOptions(userId), enabled: Boolean(userId) });
  const grants = permissions.data?.permissions;
  const tours = getFlowToursForScreen(screen, grants);

  const startFlow = useCallback(
    (tour: FlowTour) => {
      if (!grants) {
        return;
      }
      const { primary, secondary } = resolveTourProfiles(grants);
      runTour(toFlowSteps(tour, primary, grants, secondary ?? undefined), {
        eyebrow: 'Cómo funciona',
        onNavigate: (href) => router.history.push(href),
        currentPath: () => router.state.location.pathname,
      });
    },
    [grants, router],
  );

  return { tours, isReady: grants !== undefined, startFlow };
}
