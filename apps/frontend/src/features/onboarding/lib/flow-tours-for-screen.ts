import type { MyPermissionGrant } from '@sigoa/shared';
import { isPermissionGranted } from '@/hooks/use-permission';
import type { FlowRole, FlowTour } from '../content/types';
import { FLOW_TOURS } from '../content/flow-tours';

export const FLOW_ROLE_LABELS: Readonly<Record<FlowRole, string>> = {
  ADMINISTRATOR: 'Administrador',
  PRESIDENT: 'Presidente del Comité',
  MEMBER: 'Miembro del Comité',
  TEACHER: 'Docente',
  EVERYONE: 'Todos',
};

/**
 * ¿La ruta `path` corresponde al patrón? Compara segmento a segmento: `$param` coincide con
 * cualquier segmento no vacío y no hay coincidencias parciales (ni por prefijo ni por sufijo).
 */
export function matchesScreen(pattern: string, path: string): boolean {
  const patternSegments = pattern.split('/');
  const pathSegments = path.split('/');
  if (patternSegments.length !== pathSegments.length) {
    return false;
  }
  return patternSegments.every((segment, index) => {
    const actual = pathSegments[index] ?? '';
    return segment.startsWith('$') ? actual.length > 0 : segment === actual;
  });
}

/**
 * Recorridos de flujo que ofrece la pantalla de una ruta real o de un patrón. Con `grants` aplica
 * además `screenRequires` (RS-002: no se ofrece lo que el usuario no puede usar en esa pantalla).
 */
export function getFlowToursForScreen(
  path: string,
  grants?: readonly MyPermissionGrant[],
): readonly FlowTour[] {
  return FLOW_TOURS.filter((tour) =>
    tour.screens.some((screen) => {
      if (!matchesScreen(screen, path)) {
        return false;
      }
      const requirement = tour.screenRequires?.[screen];
      return (
        requirement === undefined ||
        (grants !== undefined &&
          isPermissionGranted(grants, requirement.permission, requirement.scope))
      );
    }),
  );
}
