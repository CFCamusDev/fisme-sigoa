import { alignmentStudyPlanParamsSchema } from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { AlignmentMatrixController } from './alignment-matrix.controller.js';

export type MeasurementRoutePermissionScope = 'GLOBAL' | 'OWN';

export interface AlignmentMatrixRouterDependencies {
  readonly controller: AlignmentMatrixController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: MeasurementRoutePermissionScope,
  ) => RequestHandler;
}

export function createAlignmentMatrixRouter(deps: AlignmentMatrixRouterDependencies): Router {
  const router = Router();

  // GET /alignment-matrices/:studyPlanId (HU-053, T-053-11, INC-2, RF-053, RNF-008, RNF-009)
  router.get(
    '/:studyPlanId',
    deps.authenticate,
    deps.requirePermission('matriz.ver', 'GLOBAL'),
    validateRequest({ params: alignmentStudyPlanParamsSchema }),
    deps.controller.getAlignmentMatrix,
  );

  return router;
}
