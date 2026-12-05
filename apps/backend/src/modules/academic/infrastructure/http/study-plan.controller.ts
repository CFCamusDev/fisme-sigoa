import type { RegisterStudyPlanRequest } from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { RegisterStudyPlanUseCase } from '../../application/register-study-plan.js';

export interface StudyPlanControllerDependencies {
  readonly registerStudyPlanUseCase: RegisterStudyPlanUseCase;
}

/** Controlador HTTP para `/study-plans` (HU-049, RF-049). */
export class StudyPlanController {
  private readonly registerStudyPlanUseCase: RegisterStudyPlanUseCase;

  constructor(deps: StudyPlanControllerDependencies) {
    this.registerStudyPlanUseCase = deps.registerStudyPlanUseCase;
  }

  registerStudyPlan: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { body } = getValidated<RegisterStudyPlanRequest>(res);

      const response = await this.registerStudyPlanUseCase.execute({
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
