import {
  COURSE_IMPORT_MAX_FILE_BYTES,
  COURSE_IMPORT_XLSX_MIME,
  courseImportQuerySchema,
  courseListQuerySchema,
  courseStudyPlanParamsSchema,
  registerCourseRequestSchema,
} from '@sigoa/shared';
import express, { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { CourseController } from './course.controller.js';
import { requireExcelBody } from './require-excel-body.js';
import type { AcademicRoutePermissionScope } from './study-plan.routes.js';

export interface CourseRouterDependencies {
  readonly controller: CourseController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: AcademicRoutePermissionScope,
  ) => RequestHandler;
}

export function createCourseRouter(deps: CourseRouterDependencies): Router {
  const router = Router();

  // GET /study-plans/courses/excel-template (HU-050, INC-2, RS-074)
  router.get(
    '/courses/excel-template',
    deps.authenticate,
    deps.requirePermission('academico.importar', 'GLOBAL'),
    deps.controller.downloadImportTemplate,
  );

  // GET /study-plans/:id/courses (HU-050, INC-1, RF-050, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id/courses',
    deps.authenticate,
    deps.requirePermission('academico.ver', 'GLOBAL'),
    validateRequest({
      params: courseStudyPlanParamsSchema,
      query: courseListQuerySchema,
    }),
    deps.controller.listCourses,
  );

  // POST /study-plans/:id/courses (HU-050, T-050-07, RF-050, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/:id/courses',
    deps.authenticate,
    deps.requirePermission('academico.editar', 'GLOBAL'),
    validateRequest({
      params: courseStudyPlanParamsSchema,
      body: registerCourseRequestSchema,
    }),
    deps.controller.registerCourse,
  );

  // POST /study-plans/:id/courses/import?mode=preview|confirm (HU-050, T-050-08, RF-050, RS-074)
  router.post(
    '/:id/courses/import',
    deps.authenticate,
    deps.requirePermission('academico.importar', 'GLOBAL'),
    express.raw({
      type: COURSE_IMPORT_XLSX_MIME,
      limit: COURSE_IMPORT_MAX_FILE_BYTES,
    }),
    requireExcelBody,
    validateRequest({
      params: courseStudyPlanParamsSchema,
      query: courseImportQuerySchema,
    }),
    deps.controller.importCourses,
  );

  return router;
}
