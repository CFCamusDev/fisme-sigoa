import { registerStudyPlanRequestSchema } from '@sigoa/shared';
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

  // POST /study-plans (HU-049, T-049-09, RF-049, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/',
    deps.authenticate,
    deps.requirePermission('academico.editar', 'GLOBAL'),
    validateRequest({ body: registerStudyPlanRequestSchema }),
    deps.controller.registerStudyPlan,
  );

  return router;
}
