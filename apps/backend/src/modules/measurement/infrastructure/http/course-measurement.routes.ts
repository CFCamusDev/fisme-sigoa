import {
  annex11ParamsSchema,
  annex11QuerySchema,
  courseMeasurementDetailParamsSchema,
  courseMeasurementEmptyQuerySchema,
  initiateMeasurementParamsSchema,
  initiateMeasurementRequestSchema,
  markNotEvaluatedRequestSchema,
  measurementTransitionParamsSchema,
  pendingReviewMeasurementsQuerySchema,
  registerScoresParamsSchema,
  registerScoresRequestSchema,
  returnMeasurementRequestSchema,
  reviewMeasurementRequestSchema,
  submitMeasurementRequestSchema,
} from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { MeasurementRoutePermissionScope } from './alignment-matrix.routes.js';
import type { CourseMeasurementController } from './course-measurement.controller.js';

export interface CourseMeasurementRouterDependencies {
  readonly controller: CourseMeasurementController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: MeasurementRoutePermissionScope,
  ) => RequestHandler;
}

export function createCourseOfferingMeasurementRouter(
  deps: CourseMeasurementRouterDependencies,
): Router {
  const router = Router();

  // POST /course-offerings/:id/measurements (HU-058, T-058-13, RF-058, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/:id/measurements',
    deps.authenticate,
    deps.requirePermission('medicion.registrar', 'OWN'),
    validateRequest({
      params: initiateMeasurementParamsSchema,
      body: initiateMeasurementRequestSchema,
    }),
    deps.controller.initiateMeasurement,
  );

  // GET /course-offerings/:id/instruments/:instrumentId/measurement (HU-058, INC-2, RF-058, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id/instruments/:instrumentId/measurement',
    deps.authenticate,
    deps.requirePermission('medicion.ver', 'OWN'),
    validateRequest({
      params: courseMeasurementDetailParamsSchema,
      query: courseMeasurementEmptyQuerySchema,
    }),
    deps.controller.getCourseMeasurement,
  );

  return router;
}

export function createMeasurementRecordRouter(deps: CourseMeasurementRouterDependencies): Router {
  const router = Router();

  // GET /measurements/pending-review (HU-059, INC-2, RF-059, RS-002, RNF-008, RNF-009)
  router.get(
    '/pending-review',
    deps.authenticate,
    deps.requirePermission('medicion.revisar', 'GLOBAL'),
    validateRequest({ query: pendingReviewMeasurementsQuerySchema }),
    deps.controller.listPendingReview,
  );

  // GET /measurements/:id/annex-11 (HU-060, T-060-06, RF-060, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id/annex-11',
    deps.authenticate,
    deps.requirePermission('medicion.ver', 'OWN'),
    validateRequest({ params: annex11ParamsSchema, query: annex11QuerySchema }),
    deps.controller.getAnnex11,
  );

  // GET /measurements/:id/annex-11/pdf (HU-060, T-060-07, RF-060, RN-004, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id/annex-11/pdf',
    deps.authenticate,
    deps.requirePermission('medicion.ver', 'OWN'),
    deps.requirePermission('documento.descargar', 'OWN'),
    validateRequest({ params: annex11ParamsSchema, query: annex11QuerySchema }),
    deps.controller.exportAnnex11Pdf,
  );

  // PUT /measurements/:id/records/:studentId (HU-058, T-058-14, RF-058, RS-002, RS-020, RNF-008, RNF-009)
  router.put(
    '/:id/records/:studentId',
    deps.authenticate,
    deps.requirePermission('medicion.registrar', 'OWN'),
    validateRequest({
      params: registerScoresParamsSchema,
      body: registerScoresRequestSchema,
    }),
    deps.controller.registerScores,
  );

  // POST /measurements/:id/records/:studentId/not-evaluated (HU-058, T-058-15, RF-058, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/:id/records/:studentId/not-evaluated',
    deps.authenticate,
    deps.requirePermission('medicion.registrar', 'OWN'),
    validateRequest({
      params: registerScoresParamsSchema,
      body: markNotEvaluatedRequestSchema,
    }),
    deps.controller.markNotEvaluated,
  );

  // POST /measurements/:id/submit (HU-059, T-059-06, RF-059, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/:id/submit',
    deps.authenticate,
    deps.requirePermission('medicion.enviar', 'OWN'),
    validateRequest({
      params: measurementTransitionParamsSchema,
      body: submitMeasurementRequestSchema,
    }),
    deps.controller.submitMeasurement,
  );

  // POST /measurements/:id/return (HU-059, T-059-07, RF-059, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/:id/return',
    deps.authenticate,
    deps.requirePermission('medicion.devolver', 'GLOBAL'),
    validateRequest({
      params: measurementTransitionParamsSchema,
      body: returnMeasurementRequestSchema,
    }),
    deps.controller.returnMeasurement,
  );

  // POST /measurements/:id/review (HU-059, T-059-08, RF-059, RS-002, RS-020, RS-054, RNF-008, RNF-009)
  router.post(
    '/:id/review',
    deps.authenticate,
    deps.requirePermission('medicion.revisar', 'GLOBAL'),
    validateRequest({
      params: measurementTransitionParamsSchema,
      body: reviewMeasurementRequestSchema,
    }),
    deps.controller.reviewMeasurement,
  );

  return router;
}
