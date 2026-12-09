import {
  approveInstrumentRequestSchema,
  copyInstrumentRequestSchema,
  createInstrumentRequestSchema,
  defineIndicatorsRequestSchema,
  instrumentParamsSchema,
  listInstrumentsQuerySchema,
  observeInstrumentRequestSchema,
  pendingInstrumentsQuerySchema,
  saveInstrumentCriteriaRequestSchema,
  submitInstrumentRequestSchema,
} from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { MeasurementRoutePermissionScope } from './alignment-matrix.routes.js';
import type { InstrumentController } from './instrument.controller.js';

export interface InstrumentRouterDependencies {
  readonly controller: InstrumentController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: MeasurementRoutePermissionScope,
  ) => RequestHandler;
}

export function createInstrumentRouter(deps: InstrumentRouterDependencies): Router {
  const router = Router();

  // GET /instruments (HU-055, INC-5, RF-055, RS-002, RNF-008, RNF-009)
  router.get(
    '/',
    deps.authenticate,
    deps.requirePermission('instrumento.ver', 'OWN'),
    validateRequest({ query: listInstrumentsQuerySchema }),
    deps.controller.listInstruments,
  );

  // GET /instruments/pending-approval (HU-057, INC-3, RF-057, RS-002, RNF-008, RNF-009)
  router.get(
    '/pending-approval',
    deps.authenticate,
    deps.requirePermission('instrumento.aprobar', 'GLOBAL'),
    validateRequest({ query: pendingInstrumentsQuerySchema }),
    deps.controller.listPendingInstruments,
  );

  // GET /instruments/:id (HU-055, INC-4, RF-055, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id',
    deps.authenticate,
    deps.requirePermission('instrumento.ver', 'OWN'),
    validateRequest({ params: instrumentParamsSchema }),
    deps.controller.getInstrument,
  );

  // POST /instruments (HU-055, T-055-13, RF-055, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/',
    deps.authenticate,
    deps.requirePermission('instrumento.editar', 'OWN'),
    validateRequest({ body: createInstrumentRequestSchema }),
    deps.controller.createInstrument,
  );

  // PUT /instruments/:id/criteria (HU-055, T-055-14, RF-055, RS-002, RS-020, RNF-008, RNF-009)
  router.put(
    '/:id/criteria',
    deps.authenticate,
    deps.requirePermission('instrumento.editar', 'OWN'),
    validateRequest({
      params: instrumentParamsSchema,
      body: saveInstrumentCriteriaRequestSchema,
    }),
    deps.controller.saveInstrumentCriteria,
  );

  // GET /instruments/:id/indicators (HU-056, INC-2, RF-056, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id/indicators',
    deps.authenticate,
    deps.requirePermission('instrumento.ver', 'OWN'),
    validateRequest({ params: instrumentParamsSchema }),
    deps.controller.getIndicatorMapping,
  );

  // PUT /instruments/:id/indicators (HU-056, T-056-08, RF-056, RS-002, RS-020, RNF-008, RNF-009)
  router.put(
    '/:id/indicators',
    deps.authenticate,
    deps.requirePermission('instrumento.editar', 'OWN'),
    validateRequest({
      params: instrumentParamsSchema,
      body: defineIndicatorsRequestSchema,
    }),
    deps.controller.defineIndicators,
  );

  // POST /instruments/:id/copy (HU-055, T-055-15, RF-055, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/:id/copy',
    deps.authenticate,
    deps.requirePermission('instrumento.editar', 'OWN'),
    validateRequest({
      params: instrumentParamsSchema,
      body: copyInstrumentRequestSchema,
    }),
    deps.controller.copyInstrument,
  );

  // POST /instruments/:id/submit (HU-057, T-057-06, RF-057, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/:id/submit',
    deps.authenticate,
    deps.requirePermission('instrumento.enviar', 'OWN'),
    validateRequest({
      params: instrumentParamsSchema,
      body: submitInstrumentRequestSchema,
    }),
    deps.controller.submitInstrument,
  );

  // POST /instruments/:id/observe (HU-057, T-057-07, RF-057, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/:id/observe',
    deps.authenticate,
    deps.requirePermission('instrumento.observar', 'GLOBAL'),
    validateRequest({
      params: instrumentParamsSchema,
      body: observeInstrumentRequestSchema,
    }),
    deps.controller.observeInstrument,
  );

  // POST /instruments/:id/approve (HU-057, T-057-08, RF-057, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/:id/approve',
    deps.authenticate,
    deps.requirePermission('instrumento.aprobar', 'GLOBAL'),
    validateRequest({
      params: instrumentParamsSchema,
      body: approveInstrumentRequestSchema,
    }),
    deps.controller.approveInstrument,
  );

  return router;
}
