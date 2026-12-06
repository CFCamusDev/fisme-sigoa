import type { OpenCourseOfferingRequest } from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { OpenCourseOfferingUseCase } from '../../application/open-course-offering.js';

export interface CourseOfferingControllerDependencies {
  readonly openCourseOfferingUseCase: OpenCourseOfferingUseCase;
}

/** Controlador HTTP para cursos del semestre y «Mis cursos» (HU-051, RF-051). */
export class CourseOfferingController {
  private readonly openCourseOfferingUseCase: OpenCourseOfferingUseCase;

  constructor(deps: CourseOfferingControllerDependencies) {
    this.openCourseOfferingUseCase = deps.openCourseOfferingUseCase;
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
}
