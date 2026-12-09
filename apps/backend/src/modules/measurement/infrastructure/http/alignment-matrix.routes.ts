import {
  alignmentMatrixParamsSchema,
  alignmentStudyPlanParamsSchema,
  markAlignmentCellsRequestSchema,
  openAlignmentMatrixRequestSchema,
  updateAlignmentMarkScaleRequestSchema,
} from '@sigoa/shared';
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

  // GET /alignment-matrices/:id/pdf (HU-053, T-053-13, RF-053, RN-004, RNF-008, RNF-009)
  router.get(
    '/:id/pdf',
    deps.authenticate,
    deps.requirePermission('matriz.ver', 'GLOBAL'),
    validateRequest({ params: alignmentMatrixParamsSchema }),
    deps.controller.exportAlignmentMatrixPdf,
  );

  // GET /alignment-matrices/:studyPlanId (HU-053, T-053-11, INC-2, RF-053, RNF-008, RNF-009)
  router.get(
    '/:studyPlanId',
    deps.authenticate,
    deps.requirePermission('matriz.ver', 'GLOBAL'),
    validateRequest({ params: alignmentStudyPlanParamsSchema }),
    deps.controller.getAlignmentMatrix,
  );

  // POST /alignment-matrices (HU-053, T-053-12, INC-4, RF-053, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/',
    deps.authenticate,
    deps.requirePermission('matriz.editar', 'GLOBAL'),
    validateRequest({ body: openAlignmentMatrixRequestSchema }),
    deps.controller.openAlignmentMatrix,
  );

  // PUT /alignment-matrices/:id/marks (HU-053, T-053-12, RF-053, RS-002, RS-020, RNF-008, RNF-009)
  router.put(
    '/:id/marks',
    deps.authenticate,
    deps.requirePermission('matriz.editar', 'GLOBAL'),
    validateRequest({
      params: alignmentMatrixParamsSchema,
      body: markAlignmentCellsRequestSchema,
    }),
    deps.controller.markAlignmentCells,
  );

  // PATCH /alignment-matrices/:id/mark-scale (HU-053, T-053-12, INC-5, RF-053, RN-080, RNF-008, RNF-009)
  router.patch(
    '/:id/mark-scale',
    deps.authenticate,
    deps.requirePermission('matriz.editar', 'GLOBAL'),
    validateRequest({
      params: alignmentMatrixParamsSchema,
      body: updateAlignmentMarkScaleRequestSchema,
    }),
    deps.controller.updateAlignmentMarkScale,
  );

  return router;
}
