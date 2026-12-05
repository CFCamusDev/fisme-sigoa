import express, { Router, type RequestHandler } from 'express';
import {
  STAKEHOLDER_IMPORT_MAX_FILE_BYTES,
  STAKEHOLDER_IMPORT_XLSX_MIME,
  addStakeholderListMemberRequestSchema,
  copyStakeholderListRequestSchema,
  createStakeholderListRequestSchema,
  editListMemberRepresentativeParamsSchema,
  editListMemberRepresentativeRequestSchema,
  exportStakeholderListPdfParamsSchema,
  exportStakeholderListPdfQuerySchema,
  listStakeholderListsQuerySchema,
  stakeholderImportTemplateQuerySchema,
  stakeholderListIdParamsSchema,
} from '@sigoa/shared';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import { requireExcelBody } from './require-excel-body.js';
import type { StakeholderListsController } from './stakeholder-lists.controller.js';
import type { StakeholderRoutePermissionScope } from './stakeholders.routes.js';

export interface StakeholderListsRouterDependencies {
  readonly controller: StakeholderListsController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: StakeholderRoutePermissionScope,
  ) => RequestHandler;
  readonly enablePdfExport?: boolean;
}

export function createStakeholderListsRouter(deps: StakeholderListsRouterDependencies): Router {
  const router = Router();

  // GET /stakeholder-lists/excel-template (HU-023, T-023-08, RF-023, RS-002, RS-074)
  // Se registra antes de cualquier ruta con /:id.
  router.get(
    '/excel-template',
    deps.authenticate,
    deps.requirePermission('constituyente.importar', 'GLOBAL'),
    validateRequest({ query: stakeholderImportTemplateQuerySchema }),
    deps.controller.downloadStakeholderImportTemplate,
  );

  // GET /stakeholder-lists/:id/pdf (HU-026, T-026-03, RF-026, RS-002, RS-063)
  if (deps.enablePdfExport) {
    router.get(
      '/:id/pdf',
      deps.authenticate,
      deps.requirePermission('documento.descargar', 'GLOBAL'),
      validateRequest({
        params: exportStakeholderListPdfParamsSchema,
        query: exportStakeholderListPdfQuerySchema,
      }),
      deps.controller.exportStakeholderListPdf,
    );
  }

  // POST /stakeholder-lists (HU-022, T-022-10, RF-022, RS-002, RS-020, RNF-008, RNF-009)
  // Cadena obligatoria: authenticate -> requirePermission -> validateRequest -> controller
  router.post(
    '/',
    deps.authenticate,
    deps.requirePermission('constituyente.editar', 'GLOBAL'),
    validateRequest({ body: createStakeholderListRequestSchema }),
    deps.controller.createStakeholderList,
  );

  // POST /stakeholder-lists/:id/members (HU-022, T-022-11, CA1, CA2, RF-022, RS-002, RS-020)
  // Cadena obligatoria: authenticate -> requirePermission -> validateRequest -> controller
  router.post(
    '/:id/members',
    deps.authenticate,
    deps.requirePermission('constituyente.editar', 'GLOBAL'),
    validateRequest({
      params: stakeholderListIdParamsSchema,
      body: addStakeholderListMemberRequestSchema,
    }),
    deps.controller.addStakeholderListMember,
  );

  // PATCH /stakeholder-lists/:id/members/:memberId/representative (HU-091, T-091-07, CA1, CA2, CA5)
  // Cadena obligatoria: authenticate -> requirePermission -> validateRequest -> controller
  router.patch(
    '/:id/members/:memberId/representative',
    deps.authenticate,
    deps.requirePermission('constituyente.editar', 'GLOBAL'),
    validateRequest({
      params: editListMemberRepresentativeParamsSchema,
      body: editListMemberRepresentativeRequestSchema,
    }),
    deps.controller.editListMemberRepresentative,
  );

  // POST /stakeholder-lists/:id/copy (HU-022, T-022-12, CA3, RF-022, RS-002, RS-020)
  // Cadena obligatoria: authenticate -> requirePermission -> validateRequest -> controller
  router.post(
    '/:id/copy',
    deps.authenticate,
    deps.requirePermission('constituyente.editar', 'GLOBAL'),
    validateRequest({
      params: stakeholderListIdParamsSchema,
      body: copyStakeholderListRequestSchema,
    }),
    deps.controller.copyStakeholderList,
  );

  // GET /stakeholder-lists (HU-022, T-022-13, RF-022, RS-002, RNF-008, RNF-009, RNF-012)
  // Cadena obligatoria: authenticate -> requirePermission -> validateRequest -> controller
  router.get(
    '/',
    deps.authenticate,
    deps.requirePermission('constituyente.ver', 'GLOBAL'),
    validateRequest({ query: listStakeholderListsQuerySchema }),
    deps.controller.listStakeholderLists,
  );

  // POST /stakeholder-lists/:id/import/preview (HU-023, T-023-06, CA1, CA3, RF-023, RS-002, RS-074)
  // Cadena obligatoria: authenticate -> requirePermission -> express.raw -> requireExcelBody -> validateRequest -> controller
  router.post(
    '/:id/import/preview',
    deps.authenticate,
    deps.requirePermission('constituyente.importar', 'GLOBAL'),
    express.raw({
      type: STAKEHOLDER_IMPORT_XLSX_MIME,
      limit: STAKEHOLDER_IMPORT_MAX_FILE_BYTES,
    }),
    requireExcelBody,
    validateRequest({ params: stakeholderListIdParamsSchema }),
    deps.controller.previewStakeholderImport,
  );

  // POST /stakeholder-lists/:id/import/confirm (HU-023, T-023-07, CA2, RF-023, RS-002, RS-020, RS-074)
  // Cadena obligatoria: authenticate -> requirePermission -> express.raw -> requireExcelBody -> validateRequest -> controller
  router.post(
    '/:id/import/confirm',
    deps.authenticate,
    deps.requirePermission('constituyente.importar', 'GLOBAL'),
    express.raw({
      type: STAKEHOLDER_IMPORT_XLSX_MIME,
      limit: STAKEHOLDER_IMPORT_MAX_FILE_BYTES,
    }),
    requireExcelBody,
    validateRequest({ params: stakeholderListIdParamsSchema }),
    deps.controller.confirmStakeholderImport,
  );

  return router;
}
