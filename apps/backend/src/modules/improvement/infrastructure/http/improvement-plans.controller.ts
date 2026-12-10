import {
  improvementPlanSchema,
  type CreateImprovementPlanRequestDto,
  type SubmitImprovementPlanRequestDto,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { CreateImprovementPlanUseCase } from '../../application/create-improvement-plan.js';
import type { SubmitImprovementPlanForApprovalUseCase } from '../../application/submit-improvement-plan.js';

export interface ImprovementPlansControllerDependencies {
  readonly createImprovementPlanUseCase: CreateImprovementPlanUseCase;
  readonly submitImprovementPlanForApprovalUseCase: SubmitImprovementPlanForApprovalUseCase;
}

const ROUTE = '/improvement-plans';

export class ImprovementPlansController {
  private readonly createImprovementPlanUseCase: CreateImprovementPlanUseCase;

  private readonly submitImprovementPlanForApprovalUseCase: SubmitImprovementPlanForApprovalUseCase;

  constructor(deps: ImprovementPlansControllerDependencies) {
    this.createImprovementPlanUseCase = deps.createImprovementPlanUseCase;
    this.submitImprovementPlanForApprovalUseCase = deps.submitImprovementPlanForApprovalUseCase;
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

  submitImprovementPlanForApproval: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<SubmitImprovementPlanRequestDto, { id: string }>(res);

      const result = await this.submitImprovementPlanForApprovalUseCase.execute({
        planId: params.id,
        resolutionId: body.resolutionId,
        actorId,
        ip,
        meta: { method: req.method, route: `${ROUTE}/:id/approval` },
      });

      res
        .setHeader('Cache-Control', 'no-store')
        .status(200)
        .json(improvementPlanSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };
}
