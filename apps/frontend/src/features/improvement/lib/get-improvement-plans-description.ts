import type { MyPermissionGrant } from '@sigoa/shared';
import { isPermissionGranted } from '@/hooks/use-permission';

/**
 * Subtítulo de «Plan de mejora» según lo que el usuario puede hacer (RS-002: por permisos,
 * no por nombre de rol): consulta, propuesta de plan o registro de la resolución y evaluación.
 */
export function getImprovementPlansDescription(
  grants: readonly MyPermissionGrant[] | undefined,
): string {
  if (!isPermissionGranted(grants, 'plan_mejora.editar')) {
    return 'Consulta el plan de mejora del año y el estado de cada acción.';
  }
  if (!isPermissionGranted(grants, 'resolucion.registrar')) {
    return 'Agrupa las acciones de mejora del año y propón el plan. La resolución del Decano la registra el Presidente del Comité.';
  }
  return 'Agrupa las acciones de mejora del año, registra la resolución del Decano, envía el plan a aprobación y evalúa el impacto de cada acción.';
}
