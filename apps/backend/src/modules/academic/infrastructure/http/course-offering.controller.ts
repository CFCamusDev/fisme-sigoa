import type {
  AssignTeacherRequest,
  CourseOfferingParams,
  OpenCourseOfferingRequest,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { AssignCourseOfferingTeacherUseCase } from '../../application/assign-course-offering-teacher.js';
import type { OpenCourseOfferingUseCase } from '../../application/open-course-offering.js';

export interface CourseOfferingControllerDependencies {
  readonly openCourseOfferingUseCase: OpenCourseOfferingUseCase;
  readonly assignCourseOfferingTeacherUseCase: AssignCourseOfferingTeacherUseCase;
}

/** Controlador HTTP para cursos del semestre y «Mis cursos» (HU-051, RF-051). */
export class CourseOfferingController {
  private readonly openCourseOfferingUseCase: OpenCourseOfferingUseCase;
  private readonly assignCourseOfferingTeacherUseCase: AssignCourseOfferingTeacherUseCase;

  constructor(deps: CourseOfferingControllerDependencies) {
    this.openCourseOfferingUseCase = deps.openCourseOfferingUseCase;
    this.assignCourseOfferingTeacherUseCase = deps.assignCourseOfferingTeacherUseCase;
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
}
