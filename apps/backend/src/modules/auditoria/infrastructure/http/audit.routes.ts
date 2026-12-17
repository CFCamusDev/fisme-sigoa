import { auditActorsQuerySchema, auditLogQuerySchema, auditVerifyBodySchema } from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { AuditController } from './audit.controller.js';

export interface AuditRouterDependencies {
  readonly controller: AuditController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (permission: string, scope?: 'GLOBAL' | 'OWN') => RequestHandler;
}

export function createAuditRouter(deps: AuditRouterDependencies): Router {
  const router = Router();

  // GET /auditoria (HU-071, T-071-06, RF-071, RS-044, RNF-009). Solo con `auditoria.ver` Global.
  router.get(
    '/',
    deps.authenticate,
    deps.requirePermission('auditoria.ver', 'GLOBAL'),
    validateRequest({ query: auditLogQuerySchema }),
    deps.controller.queryAudit,
  );

  router.get(
    '/actores',
    deps.authenticate,
    deps.requirePermission('auditoria.ver', 'GLOBAL'),
    validateRequest({ query: auditActorsQuerySchema }),
    deps.controller.searchActors,
  );

  // POST /auditoria/verificar (HU-071, T-071-07, RF-071, RS-042). Cuerpo vacío estricto.
  router.post(
    '/verificar',
    deps.authenticate,
    deps.requirePermission('auditoria.ver', 'GLOBAL'),
    validateRequest({ body: auditVerifyBodySchema }),
    deps.controller.verifyAudit,
  );

  return router;
}
