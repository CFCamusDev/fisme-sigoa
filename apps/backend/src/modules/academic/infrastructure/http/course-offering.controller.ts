import type {
  AssignableTeacherListQuery,
  AssignTeacherRequest,
  CourseOfferingListQuery,
  CourseOfferingParams,
  MyCoursesQuery,
  OpenCourseOfferingRequest,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { AssignCourseOfferingTeacherUseCase } from '../../application/assign-course-offering-teacher.js';
import type { ListAssignableTeachersUseCase } from '../../application/list-assignable-teachers.js';
import type { ListCourseOfferingsUseCase } from '../../application/list-course-offerings.js';
import type { ListMyCoursesUseCase } from '../../application/list-my-courses.js';
import type { OpenCourseOfferingUseCase } from '../../application/open-course-offering.js';

export interface CourseOfferingControllerDependencies {
  readonly openCourseOfferingUseCase: OpenCourseOfferingUseCase;
  readonly assignCourseOfferingTeacherUseCase: AssignCourseOfferingTeacherUseCase;
  readonly listMyCoursesUseCase: ListMyCoursesUseCase;
  readonly listCourseOfferingsUseCase: ListCourseOfferingsUseCase;
  readonly listAssignableTeachersUseCase: ListAssignableTeachersUseCase;
}

/** Controlador HTTP para cursos del semestre y «Mis cursos» (HU-051, RF-051). */
export class CourseOfferingController {
  private readonly openCourseOfferingUseCase: OpenCourseOfferingUseCase;
  private readonly assignCourseOfferingTeacherUseCase: AssignCourseOfferingTeacherUseCase;
  private readonly listMyCoursesUseCase: ListMyCoursesUseCase;
  private readonly listCourseOfferingsUseCase: ListCourseOfferingsUseCase;
  private readonly listAssignableTeachersUseCase: ListAssignableTeachersUseCase;

  constructor(deps: CourseOfferingControllerDependencies) {
    this.openCourseOfferingUseCase = deps.openCourseOfferingUseCase;
    this.assignCourseOfferingTeacherUseCase = deps.assignCourseOfferingTeacherUseCase;
    this.listMyCoursesUseCase = deps.listMyCoursesUseCase;
    this.listCourseOfferingsUseCase = deps.listCourseOfferingsUseCase;
    this.listAssignableTeachersUseCase = deps.listAssignableTeachersUseCase;
  }

  openCourseOffering: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { body } = getValidated<OpenCourseOfferingRequest>(res);

      const response = await this.openCourseOfferingUseCase.execute({
        ...body,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(201).json(response);
    } catch (error) {
      next(error);
    }
  };

  assignTeacher: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<AssignTeacherRequest, CourseOfferingParams>(res);

      const response = await this.assignCourseOfferingTeacherUseCase.execute({
        actorId,
        courseOfferingId: params.id,
        teacherId: body.teacherId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  listMyCourses: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { query } = getValidated<unknown, unknown, MyCoursesQuery>(res);

      const response = await this.listMyCoursesUseCase.execute({
        actorId,
        semesterId: query.semesterId,
        page: query.page,
        pageSize: query.pageSize,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  listCourseOfferings: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { query } = getValidated<unknown, unknown, CourseOfferingListQuery>(res);

      const response = await this.listCourseOfferingsUseCase.execute({
        actorId,
        semesterId: query.semesterId,
        page: query.page,
        pageSize: query.pageSize,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  listAssignableTeachers: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { query } = getValidated<unknown, unknown, AssignableTeacherListQuery>(res);

      const response = await this.listAssignableTeachersUseCase.execute({
        actorId,
        page: query.page,
        pageSize: query.pageSize,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };
}
