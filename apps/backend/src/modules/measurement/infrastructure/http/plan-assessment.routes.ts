import {
  approvePlanAssessmentRequestSchema,
  getPlanAssessmentQuerySchema,
  openPlanAssessmentRequestSchema,
  planAssessmentParamsSchema,
  savePlanAssessmentItemsRequestSchema,
} from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { MeasurementRoutePermissionScope } from './alignment-matrix.routes.js';
import type { PlanAssessmentController } from './plan-assessment.controller.js';

export interface PlanAssessmentRouterDependencies {
  readonly controller: PlanAssessmentController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: MeasurementRoutePermissionScope,
  ) => RequestHandler;
}

export function createPlanAssessmentRouter(deps: PlanAssessmentRouterDependencies): Router {
  const router = Router();

  // GET /plan-assessments?executionId= (HU-054, T-054-10, INC-4, RF-054, RNF-008, RNF-009)
  router.get(
    '/',
    deps.authenticate,
    deps.requirePermission('plan_assessment.ver', 'GLOBAL'),
    validateRequest({ query: getPlanAssessmentQuerySchema }),
    deps.controller.getPlanAssessment,
  );

  // POST /plan-assessments (HU-054, T-054-10, INC-5, RF-054, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/',
    deps.authenticate,
    deps.requirePermission('plan_assessment.editar', 'GLOBAL'),
    validateRequest({ body: openPlanAssessmentRequestSchema }),
    deps.controller.openPlanAssessment,
  );

  // PUT /plan-assessments/:id/items (HU-054, T-054-10, RF-054, RS-002, RS-020, RNF-008, RNF-009)
  router.put(
    '/:id/items',
    deps.authenticate,
    deps.requirePermission('plan_assessment.editar', 'GLOBAL'),
    validateRequest({
      params: planAssessmentParamsSchema,
      body: savePlanAssessmentItemsRequestSchema,
    }),
    deps.controller.savePlanAssessmentItems,
  );

  // POST /plan-assessments/:id/approve (HU-054, T-054-11, RF-054, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/:id/approve',
    deps.authenticate,
    deps.requirePermission('plan_assessment.aprobar', 'GLOBAL'),
    validateRequest({
      params: planAssessmentParamsSchema,
      body: approvePlanAssessmentRequestSchema,
    }),
    deps.controller.approvePlanAssessment,
  );

  return router;
}
