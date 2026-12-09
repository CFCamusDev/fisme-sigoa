import {
  attributeHistoryParamsSchema,
  attributeHistoryQuerySchema,
  attributeResultsQuerySchema,
  attributesBelowTargetQuerySchema,
  recalculateAttributeResultsRequestSchema,
} from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { ResultsController } from './results.controller.js';

export interface ResultsRouterDependencies {
  readonly controller: ResultsController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (permission: string, scope?: 'GLOBAL' | 'OWN') => RequestHandler;
}

export function createResultsRouter(deps: ResultsRouterDependencies): Router {
  const router = Router();

  // GET /results/graduate-attributes?semester= (HU-061, T-061-09, RF-061, RS-002, RS-061, RNF-008)
  router.get(
    '/',
    deps.authenticate,
    deps.requirePermission('resultado.ver', 'GLOBAL'),
    validateRequest({ query: attributeResultsQuerySchema }),
    deps.controller.getAttributeResults,
  );

  // GET /results/graduate-attributes/below-target?semester= (HU-062, T-062-04, RF-062, RS-062, RS-002)
  router.get(
    '/below-target',
    deps.authenticate,
    deps.requirePermission('resultado.ver', 'GLOBAL'),
    validateRequest({ query: attributesBelowTargetQuerySchema }),
    deps.controller.getAttributesBelowTarget,
  );

  // GET /results/graduate-attributes/:attributeId/history (HU-063, T-063-03, RF-063, RS-002, RNF-008)
  router.get(
    '/:attributeId/history',
    deps.authenticate,
    deps.requirePermission('resultado.ver', 'GLOBAL'),
    validateRequest({ params: attributeHistoryParamsSchema, query: attributeHistoryQuerySchema }),
    deps.controller.getAttributeHistory,
  );

  // POST /results/graduate-attributes/recalculate (HU-061, T-061-10, RF-061, RN-007, RS-002, RS-020)
  router.post(
    '/recalculate',
    deps.authenticate,
    deps.requirePermission('resultado.recalcular', 'GLOBAL'),
    validateRequest({ body: recalculateAttributeResultsRequestSchema }),
    deps.controller.recalculateAttributeResults,
  );

  return router;
}
