import type { DashboardPermissionChecker } from './modules/reportes/index.js';

export interface DashboardScopeAdapterDependencies {
  readonly authorizer: {
    assertAllowed(params: {
      actorId: string;
      permission: string;
      scope: 'GLOBAL' | 'OWN';
      meta?: { method?: string; route?: string };
    }): Promise<void>;
  };
  readonly myPermissions: {
    execute(command: { actorId: string }): Promise<{
      permissions: readonly { code: string; scope: 'GLOBAL' | 'OWN' }[];
    }>;
  };
}

/**
 * Adaptador de composición del alcance del dashboard (D5 del plan). Primero exige `reporte.ver`
 * con el alcance mínimo (si falta, el autorizador registra la denegación real) y después lee el
 * alcance efectivo, sin probar `GLOBAL` y atrapar el 403 (registraría una denegación falsa).
 */
export function createDashboardPermissionChecker(
  deps: DashboardScopeAdapterDependencies,
): DashboardPermissionChecker {
  return {
    async assertAllowed({ actorId, permission, scope, meta }) {
      await deps.authorizer.assertAllowed({
        actorId,
        permission,
        scope,
        ...(meta ? { meta } : {}),
      });
    },
    async resolveScope({ actorId }) {
      const { permissions } = await deps.myPermissions.execute({ actorId });
      const granted = permissions.find((permission) => permission.code === 'reporte.ver');
      return granted?.scope === 'GLOBAL' ? 'GLOBAL' : 'OWN';
    },
  };
}
