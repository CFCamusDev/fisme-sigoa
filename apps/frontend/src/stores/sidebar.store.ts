import { create } from 'zustand';

export interface SidebarGroupRequest {
  readonly groupId: string;
  /** Número de solicitud: cambia con cada petición para que `Sidebar` la procese una sola vez. */
  readonly seq: number;
}

export interface SidebarStoreState {
  /** Menú lateral abierto en pantallas menores a 1024 px. */
  mobileOpen: boolean;
  groupRequest: SidebarGroupRequest | null;
  open: () => void;
  close: () => void;
  toggle: () => void;
  /** Pide desplegar un grupo del menú (lo usa el tour antes de resaltar un enlace). */
  expandGroup: (groupId: string) => void;
}

const initialState = { mobileOpen: false, groupRequest: null } as const;

export const useSidebarStore = create<SidebarStoreState>((set) => ({
  ...initialState,
  open: () => set({ mobileOpen: true }),
  close: () => set({ mobileOpen: false }),
  toggle: () => set((state) => ({ mobileOpen: !state.mobileOpen })),
  expandGroup: (groupId) =>
    set((state) => ({ groupRequest: { groupId, seq: (state.groupRequest?.seq ?? 0) + 1 } })),
}));

/** Reinicia el estado del módulo; se invoca en el `afterEach` global de las pruebas. */
export function resetSidebarForTests(): void {
  useSidebarStore.setState({ ...initialState });
}
