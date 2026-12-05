import {
  markStudyPlanCurrentRequestSchema,
  registerStudyPlanRequestSchema,
  studyPlanIdParamsSchema,
  studyPlanListQuerySchema,
} from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { StudyPlanController } from './study-plan.controller.js';

export type AcademicRoutePermissionScope = 'GLOBAL' | 'OWN';

export interface StudyPlanRouterDependencies {
  readonly controller: StudyPlanController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: AcademicRoutePermissionScope,
  ) => RequestHandler;
}

export function createStudyPlanRouter(deps: StudyPlanRouterDependencies): Router {
  const router = Router();

  // GET /study-plans (HU-049, INC-1, RF-049, RNF-008, RNF-009)
  router.get(
    '/',
    deps.authenticate,
    deps.requirePermission('academico.ver', 'GLOBAL'),
    validateRequest({ query: studyPlanListQuerySchema }),
    deps.controller.listStudyPlans,
  );

  // POST /study-plans (HU-049, T-049-09, RF-049, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/',
    deps.authenticate,
    deps.requirePermission('academico.editar', 'GLOBAL'),
    validateRequest({ body: registerStudyPlanRequestSchema }),
    deps.controller.registerStudyPlan,
  );

  // POST /study-plans/:id/current (HU-049, T-049-10, RF-049, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/:id/current',
    deps.authenticate,
    deps.requirePermission('academico.editar', 'GLOBAL'),
    validateRequest({
      params: studyPlanIdParamsSchema,
      body: markStudyPlanCurrentRequestSchema,
    }),
    deps.controller.markStudyPlanCurrent,
  );

  return router;
}
