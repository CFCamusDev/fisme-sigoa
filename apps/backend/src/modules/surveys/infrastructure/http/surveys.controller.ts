import type {
  CreateSurveyRequest,
  SessionIdParam,
  SurveyQuestionIdParam,
  UpdateSurveyQuestionRequest,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { CreateSurveyFromTemplateUseCase } from '../../application/create-survey-from-template.js';
import type { EditSurveyQuestionUseCase } from '../../application/edit-survey-question.js';
import type { ListSessionSurveysUseCase } from '../../application/list-session-surveys.js';

export interface SurveysControllerDependencies {
  readonly createSurveyFromTemplateUseCase: CreateSurveyFromTemplateUseCase;
  readonly listSessionSurveysUseCase: ListSessionSurveysUseCase;
  readonly editSurveyQuestionUseCase: EditSurveyQuestionUseCase;
}

/** HTTP controller for `/sessions/:id/surveys`, `/survey-questions/:id` and `/surveys/:id/order` (HU-034). */
export class SurveysController {
  private readonly createSurveyFromTemplateUseCase: CreateSurveyFromTemplateUseCase;
  private readonly listSessionSurveysUseCase: ListSessionSurveysUseCase;
  private readonly editSurveyQuestionUseCase: EditSurveyQuestionUseCase;

  constructor(deps: SurveysControllerDependencies) {
    this.createSurveyFromTemplateUseCase = deps.createSurveyFromTemplateUseCase;
    this.listSessionSurveysUseCase = deps.listSessionSurveysUseCase;
    this.editSurveyQuestionUseCase = deps.editSurveyQuestionUseCase;
  }

  listSessionSurveys: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { id: sessionId } = getValidated(res).params as SessionIdParam;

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
      const { id: sessionId } = getValidated(res).params as SessionIdParam;
      const body = getValidated(res).body as CreateSurveyRequest;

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

  editSurveyQuestion: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { id: questionId } = getValidated(res).params as SurveyQuestionIdParam;
      const body = getValidated(res).body as UpdateSurveyQuestionRequest;

      const response = await this.editSurveyQuestionUseCase.execute({
        questionId,
        text: body.text,
        scaleId: body.scaleId,
        required: body.required,
        actorId,
      });

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  };
}
