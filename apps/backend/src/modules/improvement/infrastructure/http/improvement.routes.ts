import {
  listImprovementActionsQuerySchema,
  registerImprovementActionRequestSchema,
} from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { ImprovementController } from './improvement.controller.js';

export interface ImprovementRouterDependencies {
  readonly controller: ImprovementController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (permission: string, scope?: 'GLOBAL' | 'OWN') => RequestHandler;
}

export function createImprovementRouter(deps: ImprovementRouterDependencies): Router {
  const router = Router();

  // POST /improvement-actions (HU-064, T-064-08, RF-064, RN-091, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/',
    deps.authenticate,
    deps.requirePermission('accion_mejora.editar', 'GLOBAL'),
    validateRequest({ body: registerImprovementActionRequestSchema }),
    deps.controller.registerImprovementAction,
  );

  // GET /improvement-actions (HU-064, T-064-09, RF-064, RS-002, RNF-008, RNF-009)
  router.get(
    '/',
    deps.authenticate,
    deps.requirePermission('accion_mejora.ver', 'GLOBAL'),
    validateRequest({ query: listImprovementActionsQuerySchema }),
    deps.controller.listImprovementActions,
  );

  return router;
}
