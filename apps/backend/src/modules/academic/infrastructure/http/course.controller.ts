import type { CourseStudyPlanParams, RegisterCourseRequest } from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { RegisterCourseUseCase } from '../../application/register-course.js';

export interface CourseControllerDependencies {
  readonly registerCourseUseCase: RegisterCourseUseCase;
}

/** Controlador HTTP para cursos de un plan de estudios (HU-050, RF-050). */
export class CourseController {
  private readonly registerCourseUseCase: RegisterCourseUseCase;

  constructor(deps: CourseControllerDependencies) {
    this.registerCourseUseCase = deps.registerCourseUseCase;
  }

  registerCourse: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<RegisterCourseRequest, CourseStudyPlanParams>(res);

      const response = await this.registerCourseUseCase.execute({
        studyPlanId: params.id,
        ...body,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(201).json(response);
    } catch (error) {
      next(error);
    }
  };
}
