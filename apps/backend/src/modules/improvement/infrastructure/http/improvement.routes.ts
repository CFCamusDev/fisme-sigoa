import {
  advanceImprovementActionRequestSchema,
  evaluateActionImpactRequestSchema,
  improvementActionIdParamSchema,
  listImprovementActionsQuerySchema,
  registerActionFollowUpRequestSchema,
  registerActionReportRequestSchema,
  registerImprovementActionRequestSchema,
} from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { ImprovementController } from './improvement.controller.js';

const emptyQuerySchema = z.object({}).strict();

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

  // GET /improvement-actions/:id (HU-066, INC-2, RF-066, CA2, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id',
    deps.authenticate,
    deps.requirePermission('accion_mejora.ver', 'OWN'),
    validateRequest({ params: improvementActionIdParamSchema, query: emptyQuerySchema }),
    deps.controller.getImprovementAction,
  );

  // POST /improvement-actions/:id/advance (HU-066, T-066-07, RF-066, CA1, CA3, RS-002, RS-020, RNF-008, RNF-009)
  // El permiso Propio se completa en el caso de uso: el actor debe ser el responsable de la acción.
  router.post(
    '/:id/advance',
    deps.authenticate,
    deps.requirePermission('accion_mejora.avanzar', 'OWN'),
    validateRequest({
      params: improvementActionIdParamSchema,
      query: emptyQuerySchema,
      body: advanceImprovementActionRequestSchema,
    }),
    deps.controller.advanceImprovementAction,
  );

  // POST /improvement-actions/:id/follow-ups (HU-066, T-066-08, RF-066, CA2, CA3, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/:id/follow-ups',
    deps.authenticate,
    deps.requirePermission('accion_mejora.avanzar', 'OWN'),
    validateRequest({
      params: improvementActionIdParamSchema,
      query: emptyQuerySchema,
      body: registerActionFollowUpRequestSchema,
    }),
    deps.controller.registerActionFollowUp,
  );

  // POST /improvement-actions/:id/report (HU-067, T-067-07, RF-067, CA1, RS-002, RS-020, RNF-008, RNF-009)
  // El permiso Propio se completa en el caso de uso: el actor debe ser el responsable de la acción.
  router.post(
    '/:id/report',
    deps.authenticate,
    deps.requirePermission('accion_mejora.avanzar', 'OWN'),
    validateRequest({
      params: improvementActionIdParamSchema,
      query: emptyQuerySchema,
      body: registerActionReportRequestSchema,
    }),
    deps.controller.registerActionReport,
  );

  // POST /improvement-actions/:id/impact-evaluation (HU-067, T-067-08, RF-067, CA2, RS-002, RS-020, RNF-008, RNF-009)
  // Solo el Comité (alcance Global) evalúa el impacto: el responsable no evalúa su propia acción.
  router.post(
    '/:id/impact-evaluation',
    deps.authenticate,
    deps.requirePermission('accion_mejora.avanzar', 'GLOBAL'),
    validateRequest({
      params: improvementActionIdParamSchema,
      query: emptyQuerySchema,
      body: evaluateActionImpactRequestSchema,
    }),
    deps.controller.evaluateActionImpact,
  );

  return router;
}
