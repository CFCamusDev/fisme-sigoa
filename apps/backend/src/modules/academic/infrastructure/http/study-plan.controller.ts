import type { RegisterStudyPlanRequest, StudyPlanListQuery } from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { ListStudyPlansUseCase } from '../../application/list-study-plans.js';
import type { RegisterStudyPlanUseCase } from '../../application/register-study-plan.js';

export interface StudyPlanControllerDependencies {
  readonly registerStudyPlanUseCase: RegisterStudyPlanUseCase;
  readonly listStudyPlansUseCase: ListStudyPlansUseCase;
}

/** Controlador HTTP para `/study-plans` (HU-049, RF-049). */
export class StudyPlanController {
  private readonly registerStudyPlanUseCase: RegisterStudyPlanUseCase;
  private readonly listStudyPlansUseCase: ListStudyPlansUseCase;

  constructor(deps: StudyPlanControllerDependencies) {
    this.registerStudyPlanUseCase = deps.registerStudyPlanUseCase;
    this.listStudyPlansUseCase = deps.listStudyPlansUseCase;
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

  listStudyPlans: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { query } = getValidated<unknown, unknown, StudyPlanListQuery>(res);

      const response = await this.listStudyPlansUseCase.execute({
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
