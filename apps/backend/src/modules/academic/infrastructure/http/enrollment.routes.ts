import {
  changeEnrollmentStatusRequestSchema,
  ENROLLMENT_IMPORT_MAX_FILE_BYTES,
  ENROLLMENT_IMPORT_XLSX_MIME,
  enrollmentImportQuerySchema,
  enrollmentListQuerySchema,
  enrollmentOfferingParamsSchema,
  enrollmentParamsSchema,
  registerEnrollmentRequestSchema,
} from '@sigoa/shared';
import express, { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { EnrollmentController } from './enrollment.controller.js';
import { requireExcelBody } from './require-excel-body.js';
import type { AcademicRoutePermissionScope } from './study-plan.routes.js';

export interface EnrollmentRouterDependencies {
  readonly controller: EnrollmentController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: AcademicRoutePermissionScope,
  ) => RequestHandler;
}

export function createCourseOfferingEnrollmentsRouter(deps: EnrollmentRouterDependencies): Router {
  const router = Router();

  // GET /course-offerings/enrollments/excel-template (HU-052, INC-3, RS-074)
  router.get(
    '/enrollments/excel-template',
    deps.authenticate,
    deps.requirePermission('academico.importar', 'GLOBAL'),
    deps.controller.downloadImportTemplate,
  );

  // GET /course-offerings/:id/enrollments (HU-052, INC-1, RF-052, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id/enrollments',
    deps.authenticate,
    deps.requirePermission('academico.ver', 'GLOBAL'),
    validateRequest({
      params: enrollmentOfferingParamsSchema,
      query: enrollmentListQuerySchema,
    }),
    deps.controller.listEnrollments,
  );

  // POST /course-offerings/:id/enrollments (HU-052, INC-2, RF-052, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/:id/enrollments',
    deps.authenticate,
    deps.requirePermission('academico.editar', 'GLOBAL'),
    validateRequest({
      params: enrollmentOfferingParamsSchema,
      body: registerEnrollmentRequestSchema,
    }),
    deps.controller.registerEnrollment,
  );

  // POST /course-offerings/:id/enrollments/import?mode=preview|confirm (HU-052, T-052-09, RF-052, RS-074)
  router.post(
    '/:id/enrollments/import',
    deps.authenticate,
    deps.requirePermission('academico.importar', 'GLOBAL'),
    express.raw({
      type: ENROLLMENT_IMPORT_XLSX_MIME,
      limit: ENROLLMENT_IMPORT_MAX_FILE_BYTES,
    }),
    requireExcelBody,
    validateRequest({
      params: enrollmentOfferingParamsSchema,
      query: enrollmentImportQuerySchema,
    }),
    deps.controller.importEnrollments,
  );

  return router;
}

export function createEnrollmentsRouter(deps: EnrollmentRouterDependencies): Router {
  const router = Router();

  // PATCH /enrollments/:id/status (HU-052, T-052-10, RF-052, RS-002, RS-020, RNF-008, RNF-009)
  router.patch(
    '/:id/status',
    deps.authenticate,
    deps.requirePermission('academico.editar', 'GLOBAL'),
    validateRequest({
      params: enrollmentParamsSchema,
      body: changeEnrollmentStatusRequestSchema,
    }),
    deps.controller.changeEnrollmentStatus,
  );

  return router;
}
