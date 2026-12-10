import { dashboardQuerySchema } from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { DashboardController } from './dashboard.controller.js';

export interface DashboardRouterDependencies {
  readonly controller: DashboardController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (permission: string, scope?: 'GLOBAL' | 'OWN') => RequestHandler;
}

export function createDashboardRouter(deps: DashboardRouterDependencies): Router {
  const router = Router();

  // GET /dashboard (HU-069, T-069-06, RF-069, RS-002, RS-064, RNF-008). El alcance (Global u
  // Propio) lo resuelve el caso de uso; aquí basta el permiso con el alcance mínimo.
  router.get(
    '/',
    deps.authenticate,
    deps.requirePermission('reporte.ver', 'OWN'),
    validateRequest({ query: dashboardQuerySchema }),
    deps.controller.getDashboard,
  );

  return router;
}
