import { Router } from 'express';

export interface MinutesModuleRouters {
  readonly minutes: Router;
}

/**
 * Módulo de actas de sesión (HU-042, RF-042). Este tramo solo crea el dominio y la persistencia;
 * las rutas se montan cuando exista el caso de uso (los routers vacíos no responden nada).
 */
export function createMinutesModule(): MinutesModuleRouters {
  return { minutes: Router() };
}
