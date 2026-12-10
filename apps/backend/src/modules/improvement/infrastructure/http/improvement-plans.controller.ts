import { improvementPlanSchema, type CreateImprovementPlanRequestDto } from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { CreateImprovementPlanUseCase } from '../../application/create-improvement-plan.js';

export interface ImprovementPlansControllerDependencies {
  readonly createImprovementPlanUseCase: CreateImprovementPlanUseCase;
}

const ROUTE = '/improvement-plans';

export class ImprovementPlansController {
  private readonly createImprovementPlanUseCase: CreateImprovementPlanUseCase;

  constructor(deps: ImprovementPlansControllerDependencies) {
    this.createImprovementPlanUseCase = deps.createImprovementPlanUseCase;
  }

  createImprovementPlan: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { body } = getValidated<CreateImprovementPlanRequestDto>(res);

      const result = await this.createImprovementPlanUseCase.execute({
        year: body.year,
        actionIds: body.actionIds,
        actorId,
        ip,
        meta: { method: req.method, route: ROUTE },
      });

      res
        .setHeader('Cache-Control', 'no-store')
        .status(201)
        .json(improvementPlanSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };
}
