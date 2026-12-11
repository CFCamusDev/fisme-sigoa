import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, beforeAll, vi } from 'vitest';
import { drainInFlightForTests } from '@/lib/shared-in-flight';
import { useAuthStore } from '@/stores/auth.store';
import { resetSidebarForTests } from '@/stores/sidebar.store';
import { server } from './msw/server';

const globalForMsw = globalThis as typeof globalThis & {
  __sigoaMswListening?: boolean;
};

beforeAll(() => {
  // Con isolate: false en Vitest, varios archivos comparten el mismo worker y la instancia de MSW.
  // Evitamos cerrar y reabrir server entre archivos para no desenganchar los interceptores en vuelo.
  if (!globalForMsw.__sigoaMswListening) {
    server.listen();
    globalForMsw.__sigoaMswListening = true;
  }
  if (typeof window !== 'undefined') {
    window.scrollTo = vi.fn();
  }
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useAuthStore.getState().clearAuthSession();
  resetSidebarForTests();
  if (typeof window !== 'undefined' && typeof window.localStorage?.clear === 'function') {
    window.localStorage.clear();
  }
  server.resetHandlers();
  const leaked = drainInFlightForTests();
  if (leaked.length > 0) {
    throw new Error(
      `La prueba terminó dejando operaciones shareInFlight en vuelo: ${leaked.join(', ')}. ` +
        'Usa una promesa controlada (gate/release) y espera a que la mutación termine antes de salir del test.',
    );
  }
});
