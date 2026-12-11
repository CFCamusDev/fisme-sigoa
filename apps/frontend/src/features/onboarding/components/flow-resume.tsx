import { useEffect } from 'react';
import { useRouterState } from '@tanstack/react-router';
import { useAuth } from '@/hooks/use-auth';
import { FLOW_TOURS } from '../content/flow-tours';
import { useFlowTours } from '../hooks/use-flow-tours';
import { consumeFlowResume } from '../lib/flow-resume';
import { matchesScreen } from '../lib/flow-tours-for-screen';
import { stepScreen } from '../lib/resolve-flow-tour';

/**
 * Continúa un recorrido de «Cómo funciona» tras «Ir a …» (HU-095, D13). Lee y consume el estado una
 * sola vez al resolverse la ruta (también bajo StrictMode) y reanuda en el primer paso, desde el
 * guardado, cuya pantalla coincide con la ruta nueva; si ninguno coincide, descarta el estado.
 * No dibuja nada.
 */
export function FlowResume() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { user } = useAuth();
  const { isReady, startFlow } = useFlowTours(pathname);
  const userId = user?.id ?? '';

  useEffect(() => {
    if (!isReady || !userId) {
      return;
    }
    const state = consumeFlowResume(userId);
    if (!state) {
      return;
    }
    const tour = FLOW_TOURS.find((candidate) => candidate.id === state.flowId);
    const index = tour?.steps.findIndex((step, position) => {
      const screen = stepScreen(step);
      return position >= state.index && screen !== undefined && matchesScreen(screen, pathname);
    });
    if (tour && index !== undefined && index >= 0) {
      startFlow(tour, index);
    }
  }, [isReady, pathname, startFlow, userId]);

  return null;
}
