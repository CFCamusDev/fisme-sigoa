import type { CreateSurveyRequest, SessionIdParam } from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { CreateSurveyFromTemplateUseCase } from '../../application/create-survey-from-template.js';

export interface SurveysControllerDependencies {
  readonly createSurveyFromTemplateUseCase: CreateSurveyFromTemplateUseCase;
}

/** HTTP controller for `/sessions/:id/surveys` (HU-034). */
export class SurveysController {
  private readonly createSurveyFromTemplateUseCase: CreateSurveyFromTemplateUseCase;

  constructor(deps: SurveysControllerDependencies) {
    this.createSurveyFromTemplateUseCase = deps.createSurveyFromTemplateUseCase;
  }

  createSurvey: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { id: sessionId } = getValidated(req, 'params') as SessionIdParam;
      const body = req.body as CreateSurveyRequest;

      const response = await this.createSurveyFromTemplateUseCase.execute({
        sessionId,
        title: body.title,
        executionIds: body.executionIds,
        actorId,
      });

      res.setHeader('Cache-Control', 'no-store').status(201).json(response);
    } catch (error) {
      next(error);
    }
  };
}
