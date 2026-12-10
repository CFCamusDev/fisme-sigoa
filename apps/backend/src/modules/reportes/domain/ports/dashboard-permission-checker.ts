import type { DashboardScope } from '../policies/dashboard-scope.js';

export interface DashboardPermissionChecker {
  /**
   * Exige el permiso `reporte.ver` con el alcance mínimo antes de resolver el alcance efectivo.
   * Lanza `ForbiddenError` y registra la denegación si no tiene el permiso (RS-002).
   */
  assertAllowed(params: {
    actorId: string;
    permission: 'reporte.ver';
    scope: 'OWN';
    meta?: { method?: string; route?: string };
  }): Promise<void>;

  /**
   * Devuelve el alcance efectivo (`GLOBAL` u `OWN`) del actor para `reporte.ver`.
   */
  resolveScope(params: { actorId: string }): Promise<DashboardScope>;
}
