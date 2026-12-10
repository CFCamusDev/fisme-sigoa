import { createImprovementPlanRequestSchema } from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { ImprovementPlansController } from './improvement-plans.controller.js';

export interface ImprovementPlansRouterDependencies {
  readonly controller: ImprovementPlansController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (permission: string, scope?: 'GLOBAL' | 'OWN') => RequestHandler;
}

export function createImprovementPlansRouter(deps: ImprovementPlansRouterDependencies): Router {
  const router = Router();

  // POST /improvement-plans (HU-065, T-065-08, RF-065, RN-093, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/',
    deps.authenticate,
    deps.requirePermission('plan_mejora.editar', 'GLOBAL'),
    validateRequest({ body: createImprovementPlanRequestSchema }),
    deps.controller.createImprovementPlan,
  );

  return router;
}
