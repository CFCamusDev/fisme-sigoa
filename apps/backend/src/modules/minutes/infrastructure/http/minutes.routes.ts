import {
  correctMinutesBodySchema,
  correctMinutesQuerySchema,
  downloadMinutesPdfParamsSchema,
  downloadMinutesPdfQuerySchema,
  editMinutesBodySchema,
  editMinutesQuerySchema,
  generateMinutesBodySchema,
  minutesIdParamSchema,
  minutesQuerySchema,
  returnMinutesToDraftBodySchema,
  sessionIdParamSchema,
  signMinutesQuerySchema,
  submitMinutesForReviewBodySchema,
} from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { MinutesController } from './minutes.controller.js';
import { minutesSignedPdfBody } from './minutes-signed-pdf-body.js';

export interface MinutesRouterDependencies {
  readonly controller: MinutesController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (permission: string, scope?: 'GLOBAL' | 'OWN') => RequestHandler;
}

/** Rutas del acta anidadas en la sesión; se montan en `/sessions` (HU-042, T-042-11). */
export function createMinutesRouter(deps: MinutesRouterDependencies): Router {
  const router = Router();

  // POST /sessions/:id/minutes (HU-042, CA1, RF-042, RS-002, RS-020, RS-026, RNF-008, RNF-009)
  // Cadena obligatoria: authenticate -> requirePermission -> validateRequest -> controlador
  router.post(
    '/:id/minutes',
    deps.authenticate,
    deps.requirePermission('acta.editar', 'GLOBAL'),
    validateRequest({
      params: sessionIdParamSchema,
      query: minutesQuerySchema,
      body: generateMinutesBodySchema,
    }),
    deps.controller.generateMinutes,
  );

  // GET /sessions/:id/minutes (HU-042, CA2, RF-042, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id/minutes',
    deps.authenticate,
    deps.requirePermission('acta.ver', 'GLOBAL'),
    validateRequest({ params: sessionIdParamSchema, query: minutesQuerySchema }),
    deps.controller.getMinutes,
  );

  return router;
}

/** Rutas del acta por su identificador; se montan en `/minutes` (HU-043, T-043-04). */
export function createMinutesByIdRouter(deps: MinutesRouterDependencies): Router {
  const router = Router();

  // GET /minutes/:id (HU-046, CA2, RF-046, RS-002, RNF-008, RNF-009): consulta por id, también una original Anulada
  router.get(
    '/:id',
    deps.authenticate,
    deps.requirePermission('acta.ver', 'GLOBAL'),
    validateRequest({ params: minutesIdParamSchema, query: minutesQuerySchema }),
    deps.controller.getMinutesById,
  );

  // PATCH /minutes/:id (HU-043, CA1, CA2, RF-043, RS-002, RS-020, RNF-008, RNF-009)
  // Cadena obligatoria: authenticate -> requirePermission -> validateRequest -> controlador
  router.patch(
    '/:id',
    deps.authenticate,
    deps.requirePermission('acta.editar', 'GLOBAL'),
    validateRequest({
      params: minutesIdParamSchema,
      query: editMinutesQuerySchema,
      body: editMinutesBodySchema,
    }),
    deps.controller.editMinutes,
  );

  // POST /minutes/:id/review (HU-044, CA1, HU-093, CA1, CA8, RF-044, RS-002, RS-020, RS-034, RNF-008, RNF-009)
  // Congela firmantes, resultados y metadatos de evidencias de imagen (409 si está desactualizada o proceso cerrado)
  router.post(
    '/:id/review',
    deps.authenticate,
    deps.requirePermission('acta.enviar_revision', 'GLOBAL'),
    validateRequest({
      params: minutesIdParamSchema,
      query: editMinutesQuerySchema,
      body: submitMinutesForReviewBodySchema,
    }),
    deps.controller.submitForReview,
  );

  // POST /minutes/:id/return (HU-044, CA2, RF-044, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/:id/return',
    deps.authenticate,
    deps.requirePermission('acta.editar', 'GLOBAL'),
    validateRequest({
      params: minutesIdParamSchema,
      query: editMinutesQuerySchema,
      body: returnMinutesToDraftBodySchema,
    }),
    deps.controller.returnToDraft,
  );

  // POST /minutes/:id/sign (HU-045, CA1, CA2, RF-045, RS-002, RS-020, RS-026, RNF-008, RNF-009, RNF-013)
  // Cadena obligatoria: authenticate -> requirePermission -> cuerpo binario -> validateRequest -> controlador
  router.post(
    '/:id/sign',
    deps.authenticate,
    deps.requirePermission('acta.firmar', 'GLOBAL'),
    minutesSignedPdfBody(),
    validateRequest({ params: minutesIdParamSchema, query: signMinutesQuerySchema }),
    deps.controller.signMinutes,
  );

  // POST /minutes/:id/correct (HU-046, CA1, CA2, RF-046, RS-002, RS-003, RS-020, RNF-008, RNF-009)
  // Cadena obligatoria: authenticate -> requirePermission -> validateRequest -> controlador
  router.post(
    '/:id/correct',
    deps.authenticate,
    deps.requirePermission('acta.anular', 'GLOBAL'),
    validateRequest({
      params: minutesIdParamSchema,
      query: correctMinutesQuerySchema,
      body: correctMinutesBodySchema,
    }),
    deps.controller.correctMinutes,
  );

  // GET /minutes/:id/pdf (HU-047, CA1, HU-093, CA3-CA7, RF-047, RS-002, RS-063, RS-072, RNF-008, RNF-009)
  // Cadena obligatoria: authenticate -> requirePermission -> validateRequest -> controlador
  // Respuestas por evidencia: 502 si falla el hash SHA-256; 503 si el almacén no está disponible
  router.get(
    '/:id/pdf',
    deps.authenticate,
    deps.requirePermission('documento.descargar', 'GLOBAL'),
    validateRequest({
      params: downloadMinutesPdfParamsSchema,
      query: downloadMinutesPdfQuerySchema,
    }),
    deps.controller.downloadMinutesPdf,
  );

  // GET /minutes/:id/signed-pdf (HU-096, T-096-30, CA13, RF-045, RF-047, RS-063, RS-072)
  // Entrega el archivo firmado escaneado verificando SHA-256 y auditando DOWNLOAD
  router.get(
    '/:id/signed-pdf',
    deps.authenticate,
    deps.requirePermission('documento.descargar', 'GLOBAL'),
    validateRequest({
      params: downloadMinutesPdfParamsSchema,
      query: downloadMinutesPdfQuerySchema,
    }),
    deps.controller.downloadMinutesSignedPdf,
  );

  return router;
}
