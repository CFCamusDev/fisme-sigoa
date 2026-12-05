import {
  addSessionEvidenceLinkBodySchema,
  evidenceIdParamSchema,
  sessionIdParamSchema,
  uploadSessionEvidenceQuerySchema,
} from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import { sessionEvidenceBody } from './session-evidence-body.js';
import type { SessionEvidencesController } from './session-evidences.controller.js';

const emptyQuerySchema = z.object({}).strict();

export interface SessionEvidencesRouterDependencies {
  readonly controller: SessionEvidencesController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (permission: string, scope?: 'GLOBAL' | 'OWN') => RequestHandler;
}

/** Rutas anidadas en la sesión; se montan en `/sessions` (HU-041, T-041-06). */
export function createSessionEvidencesRouter(deps: SessionEvidencesRouterDependencies): Router {
  const router = Router();

  // POST /sessions/:id/evidences (HU-041, CA1, CA2, RF-041, RS-002, RS-020, RNF-008, RNF-009, RNF-013)
  // Cadena obligatoria: authenticate -> requirePermission -> cuerpo binario -> validateRequest -> controlador
  router.post(
    '/:id/evidences',
    deps.authenticate,
    deps.requirePermission('sesion.editar', 'GLOBAL'),
    sessionEvidenceBody(),
    validateRequest({ params: sessionIdParamSchema, query: uploadSessionEvidenceQuerySchema }),
    deps.controller.uploadEvidence,
  );

  // POST /sessions/:id/evidences/links (HU-041, RF-041, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/:id/evidences/links',
    deps.authenticate,
    deps.requirePermission('sesion.editar', 'GLOBAL'),
    validateRequest({
      params: sessionIdParamSchema,
      query: emptyQuerySchema,
      body: addSessionEvidenceLinkBodySchema,
    }),
    deps.controller.addLink,
  );

  // GET /sessions/:id/evidences (HU-041, RF-041, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id/evidences',
    deps.authenticate,
    deps.requirePermission('sesion.ver', 'GLOBAL'),
    validateRequest({ params: sessionIdParamSchema, query: emptyQuerySchema }),
    deps.controller.listEvidences,
  );

  return router;
}

/** Rutas de una evidencia concreta; se montan en `/evidences` (HU-041, T-041-07). */
export function createEvidencesRouter(deps: SessionEvidencesRouterDependencies): Router {
  const router = Router();

  // DELETE /evidences/:id (HU-041, HU-093, CA2, RF-041, RS-002, RS-020, RS-071, RNF-008, RNF-009)
  // Responde 409 (`SessionEvidenceFrozenError`) si la evidencia pertenece a un acta En revisión o Firmada
  router.delete(
    '/:id',
    deps.authenticate,
    deps.requirePermission('sesion.editar', 'GLOBAL'),
    validateRequest({ params: evidenceIdParamSchema, query: emptyQuerySchema }),
    deps.controller.deleteEvidence,
  );

  return router;
}
