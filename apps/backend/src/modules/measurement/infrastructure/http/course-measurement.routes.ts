import { Router, type RequestHandler } from 'express';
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
  _deps: CourseMeasurementRouterDependencies,
): Router {
  return Router();
}

export function createMeasurementRecordRouter(_deps: CourseMeasurementRouterDependencies): Router {
  return Router();
}
