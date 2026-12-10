import type { DashboardScope } from '../policies/dashboard-scope.js';

export interface DashboardPermissionChecker {
  /**
   * Exige `reporte.ver` y devuelve el alcance efectivo del actor. Lanza `ForbiddenError` (y
   * registra la denegación) si no tiene el permiso (RS-002).
   */
  resolveScope(params: {
    actorId: string;
    meta?: { method?: string; route?: string };
  }): Promise<DashboardScope>;
}
