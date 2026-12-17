import {
  IMPROVEMENT_PLAN_ID_MAX_LENGTH,
  closeImprovementPlanRequestSchema,
  createImprovementPlanRequestSchema,
  improvementPlanAnnexParamsSchema,
  listImprovementPlansQuerySchema,
  submitImprovementPlanRequestSchema,
} from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { ImprovementPlansController } from './improvement-plans.controller.js';

export interface ImprovementPlansRouterDependencies {
  readonly controller: ImprovementPlansController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (permission: string, scope?: 'GLOBAL' | 'OWN') => RequestHandler;
}

const planIdParamsSchema = z
  .object({
    id: z.string().trim().min(1).max(IMPROVEMENT_PLAN_ID_MAX_LENGTH),
  })
  .strict();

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

  // POST /improvement-plans/:id/approval (HU-065, T-065-09, RF-065, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/:id/approval',
    deps.authenticate,
    deps.requirePermission('plan_mejora.editar', 'GLOBAL'),
    validateRequest({ params: planIdParamsSchema, body: submitImprovementPlanRequestSchema }),
    deps.controller.submitImprovementPlanForApproval,
  );

  // POST /improvement-plans/:id/close (HU-096, T-096-12, LS 5.12, RF-065, RF-067, RS-003, RS-020)
  router.post(
    '/:id/close',
    deps.authenticate,
    deps.requirePermission('plan_mejora.editar', 'GLOBAL'),
    validateRequest({ params: planIdParamsSchema, body: closeImprovementPlanRequestSchema }),
    deps.controller.closeImprovementPlan,
  );

  // GET /improvement-plans (HU-065, INC-1, RF-065, RS-002, RNF-008, RNF-009)
  router.get(
    '/',
    deps.authenticate,
    deps.requirePermission('plan_mejora.ver', 'GLOBAL'),
    validateRequest({ query: listImprovementPlansQuerySchema }),
    deps.controller.listImprovementPlans,
  );

  // GET /improvement-plans/:id (HU-065, INC-1, RF-065, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id',
    deps.authenticate,
    deps.requirePermission('plan_mejora.ver', 'GLOBAL'),
    validateRequest({ params: planIdParamsSchema }),
    deps.controller.getImprovementPlan,
  );

  // GET /improvement-plans/:id/annex-4/pdf (HU-068, T-068-03, RF-068, RN-041, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id/annex-4/pdf',
    deps.authenticate,
    deps.requirePermission('documento.descargar', 'GLOBAL'),
    validateRequest({ params: improvementPlanAnnexParamsSchema, query: z.object({}).strict() }),
    deps.controller.exportImprovementPlanAnnex,
  );

  return router;
}
