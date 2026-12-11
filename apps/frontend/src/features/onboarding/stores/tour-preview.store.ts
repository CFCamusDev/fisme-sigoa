import { create } from 'zustand';
import type { TourPreviewId } from '../content/tour-previews';

export interface TourPreviewState {
  /** Vista previa que el paso activo del recorrido pide montar (una sola a la vez). */
  activePreview: TourPreviewId | null;
  /** Idempotente: pedir la misma vista previa otra vez no cambia nada. */
  show: (id: TourPreviewId) => void;
  /** Idempotente: ocultar sin vista previa activa no cambia nada. */
  hide: () => void;
}

export const useTourPreviewStore = create<TourPreviewState>((set) => ({
  activePreview: null,
  show: (id) => set((state) => (state.activePreview === id ? state : { activePreview: id })),
  hide: () => set((state) => (state.activePreview === null ? state : { activePreview: null })),
}));

/** Reinicia el estado del módulo; se invoca en el `afterEach` de las pruebas. */
export function resetTourPreviewForTests(): void {
  useTourPreviewStore.setState({ activePreview: null });
}
