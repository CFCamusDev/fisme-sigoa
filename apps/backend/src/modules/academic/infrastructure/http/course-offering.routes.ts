import {
  assignableTeacherListQuerySchema,
  assignTeacherRequestSchema,
  courseOfferingListQuerySchema,
  courseOfferingParamsSchema,
  myCoursesQuerySchema,
  openCourseOfferingRequestSchema,
} from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { CourseOfferingController } from './course-offering.controller.js';
import type { AcademicRoutePermissionScope } from './study-plan.routes.js';

export interface CourseOfferingRouterDependencies {
  readonly controller: CourseOfferingController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: AcademicRoutePermissionScope,
  ) => RequestHandler;
}

export function createCourseOfferingsRouter(deps: CourseOfferingRouterDependencies): Router {
  const router = Router();

  // GET /course-offerings/teachers (HU-051, INC-2, RF-051, RS-002, RNF-008, RNF-009)
  router.get(
    '/teachers',
    deps.authenticate,
    deps.requirePermission('academico.editar', 'GLOBAL'),
    validateRequest({
      query: assignableTeacherListQuerySchema,
    }),
    deps.controller.listAssignableTeachers,
  );

  // GET /course-offerings (HU-051, INC-1, RF-051, RS-002, RNF-008, RNF-009)
  router.get(
    '/',
    deps.authenticate,
    deps.requirePermission('academico.ver', 'GLOBAL'),
    validateRequest({
      query: courseOfferingListQuerySchema,
    }),
    deps.controller.listCourseOfferings,
  );

  // POST /course-offerings (HU-051, T-051-07, RF-051, RS-002, RS-020, RNF-008, RNF-009)
  router.post(
    '/',
    deps.authenticate,
    deps.requirePermission('academico.editar', 'GLOBAL'),
    validateRequest({
      body: openCourseOfferingRequestSchema,
    }),
    deps.controller.openCourseOffering,
  );

  // PATCH /course-offerings/:id/teacher (HU-051, T-051-08, RF-051, RS-002, RS-020, RNF-008, RNF-009)
  router.patch(
    '/:id/teacher',
    deps.authenticate,
    deps.requirePermission('academico.editar', 'GLOBAL'),
    validateRequest({
      params: courseOfferingParamsSchema,
      body: assignTeacherRequestSchema,
    }),
    deps.controller.assignTeacher,
  );

  return router;
}

export function createMyCoursesRouter(deps: CourseOfferingRouterDependencies): Router {
  const router = Router();

  // GET /my-courses (HU-051, T-051-09, RF-051, RS-011, RNF-008, RNF-009)
  router.get(
    '/',
    deps.authenticate,
    deps.requirePermission('academico.ver', 'OWN'),
    validateRequest({
      query: myCoursesQuerySchema,
    }),
    deps.controller.listMyCourses,
  );

  return router;
}
