import { useEffect } from 'react';
import { useRouterState } from '@tanstack/react-router';
import { useTour } from '../hooks/use-tour';

const TOUR_START_PATHS: readonly string[] = ['/', '/dashboard'];

/**
 * Inicia el tour de bienvenida la primera vez que el usuario entra al dashboard (HU-073, CA1).
 * No dibuja nada. La marca «visto» se escribe antes de iniciar, de modo que el segundo disparo
 * del efecto (StrictMode, remontaje al cambiar de ruta) no vuelve a iniciarlo.
 */
export function TourAutoStart() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const { isReady, startIfFirstVisit } = useTour();
  const isStartPath = TOUR_START_PATHS.includes(pathname);

  useEffect(() => {
    if (isReady && isStartPath) {
      startIfFirstVisit();
    }
  }, [isReady, isStartPath, startIfFirstVisit]);

  return null;
}
