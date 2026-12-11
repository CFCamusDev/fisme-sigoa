import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { permissionsQueryOptions } from '@/features/authorization';
import { useAuth } from '@/hooks/use-auth';
import type { FlowTour } from '../content/types';
import type { MilestoneProgress } from '../lib/build-role-tour';
import { saveFlowResume } from '../lib/flow-resume';
import { getFlowToursForScreen } from '../lib/flow-tours-for-screen';
import { resolveTourProfiles } from '../lib/resolve-tour-profiles';
import { toFlowSteps } from '../lib/to-flow-steps';
import { startTour as runTour } from '../lib/tour-runner';
import { useOnboardingProgress } from './use-onboarding-progress';

export interface UseFlowToursResult {
  readonly tours: readonly FlowTour[];
  readonly isReady: boolean;
  /** Inicia el recorrido (desde `startIndex` al reanudar tras navegar). */
  readonly startFlow: (tour: FlowTour, startIndex?: number) => void;
}

/**
 * Recorridos de flujo de una pantalla («Cómo funciona», HU-095, CA7). Usa el mismo punto de entrada
 * del tour (`startTour`): mientras haya un recorrido abierto, las llamadas adicionales se ignoran.
 * «Ir a …» guarda dónde seguir (un solo uso) para que el recorrido continúe en la pantalla nueva.
 */
export function useFlowTours(screen: string): UseFlowToursResult {
  const { user } = useAuth();
  const router = useRouter();
  const userId = user?.id ?? '';
  const permissions = useQuery({ ...permissionsQueryOptions(userId), enabled: Boolean(userId) });
  const progressQuery = useOnboardingProgress();
  const grants = permissions.data?.permissions;
  const tours = getFlowToursForScreen(screen, grants);
  const milestones = progressQuery.data?.milestones;
  const progress = useMemo<MilestoneProgress | undefined>(
    () =>
      milestones
        ? new Map(milestones.map((entry) => [entry.key, entry.done ? 'DONE' : 'PENDING'] as const))
        : undefined,
    [milestones],
  );
  const progressSettled = progressQuery.isSuccess || progressQuery.isError;

  const startFlow = useCallback(
    (tour: FlowTour, startIndex = 0) => {
      if (!grants) {
        return;
      }
      const { primary, secondary } = resolveTourProfiles(grants);
      const currentPath = () => router.state.location.pathname;
      runTour(
        toFlowSteps(tour, primary, grants, secondary ?? undefined, {
          currentPath: currentPath(),
          ...(progress ? { progress } : {}),
        }),
        {
          eyebrow: 'Cómo funciona',
          startIndex,
          currentPath,
          onAdvance: (stepIndex) => {
            saveFlowResume({ userId, flowId: tour.id, index: stepIndex });
          },
          onNavigate: (href, stepIndex) => {
            saveFlowResume({ userId, flowId: tour.id, index: stepIndex });
            router.history.push(href);
          },
        },
      );
    },
    [grants, progress, router, userId],
  );

  return { tours, isReady: grants !== undefined && progressSettled, startFlow };
}
