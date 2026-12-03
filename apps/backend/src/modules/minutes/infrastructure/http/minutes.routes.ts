import { generateMinutesBodySchema, minutesQuerySchema, sessionIdParamSchema } from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { MinutesController } from './minutes.controller.js';

export interface MinutesRouterDependencies {
  readonly controller: MinutesController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (permission: string, scope?: 'GLOBAL' | 'OWN') => RequestHandler;
}

/** Rutas del acta anidadas en la sesión; se montan en `/sessions` (HU-042, T-042-11). */
export function createMinutesRouter(deps: MinutesRouterDependencies): Router {
  const router = Router();

  // POST /sessions/:id/minutes (HU-042, CA1, RF-042, RS-002, RS-020, RS-026, RNF-008, RNF-009)
  // Cadena obligatoria: authenticate -> requirePermission -> validateRequest -> controlador
  router.post(
    '/:id/minutes',
    deps.authenticate,
    deps.requirePermission('acta.editar', 'GLOBAL'),
    validateRequest({
      params: sessionIdParamSchema,
      query: minutesQuerySchema,
      body: generateMinutesBodySchema,
    }),
    deps.controller.generateMinutes,
  );

  // GET /sessions/:id/minutes (HU-042, CA2, RF-042, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id/minutes',
    deps.authenticate,
    deps.requirePermission('acta.ver', 'GLOBAL'),
    validateRequest({ params: sessionIdParamSchema, query: minutesQuerySchema }),
    deps.controller.getMinutes,
  );

  return router;
}
