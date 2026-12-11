import type { FlowRole, FlowTour } from '../content/types';
import { FLOW_TOURS } from '../content/flow-tours';

export const FLOW_ROLE_LABELS: Readonly<Record<FlowRole, string>> = {
  ADMINISTRATOR: 'Administrador',
  PRESIDENT: 'Presidente del Comité',
  MEMBER: 'Miembro del Comité',
  TEACHER: 'Docente',
  EVERYONE: 'Todos',
};

/** Recorridos de flujo que ofrece la pantalla de la ruta exacta (sin coincidencias parciales). */
export function getFlowToursForScreen(pathname: string): readonly FlowTour[] {
  return FLOW_TOURS.filter((tour) => tour.screens.includes(pathname));
}
