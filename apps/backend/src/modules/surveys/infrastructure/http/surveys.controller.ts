import type { CreateSurveyRequest, SessionIdParam } from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { CreateSurveyFromTemplateUseCase } from '../../application/create-survey-from-template.js';
import type { ListSessionSurveysUseCase } from '../../application/list-session-surveys.js';

export interface SurveysControllerDependencies {
  readonly createSurveyFromTemplateUseCase: CreateSurveyFromTemplateUseCase;
  readonly listSessionSurveysUseCase: ListSessionSurveysUseCase;
}

/** HTTP controller for `/sessions/:id/surveys` (HU-034). */
export class SurveysController {
  private readonly createSurveyFromTemplateUseCase: CreateSurveyFromTemplateUseCase;
  private readonly listSessionSurveysUseCase: ListSessionSurveysUseCase;

  constructor(deps: SurveysControllerDependencies) {
    this.createSurveyFromTemplateUseCase = deps.createSurveyFromTemplateUseCase;
    this.listSessionSurveysUseCase = deps.listSessionSurveysUseCase;
  }

  listSessionSurveys: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { id: sessionId } = getValidated(req).params as SessionIdParam;

      const response = await this.listSessionSurveysUseCase.execute({
        sessionId,
        actorId,
      });

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  createSurvey: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { id: sessionId } = getValidated(req).params as SessionIdParam;
      const body = getValidated(req).body as CreateSurveyRequest;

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
