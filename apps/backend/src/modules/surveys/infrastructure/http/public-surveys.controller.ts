import type {
  PublicTokenParam,
  SubmitInvitationResponseRequest,
  SubmitSessionResponseRequest,
} from '@sigoa/shared';
import type { NextFunction, Request, Response } from 'express';
import type { GetPublicSurveyUseCase } from '../../application/use-cases/get-public-survey.js';
import type { RespondBySessionLinkUseCase } from '../../application/use-cases/respond-by-session-link.js';
import type { RespondByTokenUseCase } from '../../application/use-cases/respond-by-token.js';

export interface PublicSurveysControllerDeps {
  readonly getPublicSurveyUseCase: GetPublicSurveyUseCase;
  readonly respondByTokenUseCase: RespondByTokenUseCase;
  readonly respondBySessionLinkUseCase: RespondBySessionLinkUseCase;
}

export class PublicSurveysController {
  constructor(private readonly deps: PublicSurveysControllerDeps) {}

  getByInvitationToken = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { token } = req.params as PublicTokenParam;
      const result = await this.deps.getPublicSurveyUseCase.execute({
        via: 'INVITATION',
        token,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  respondByInvitationToken = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { token } = req.params as PublicTokenParam;
      const body = req.body as SubmitInvitationResponseRequest;
      const result = await this.deps.respondByTokenUseCase.execute({
        token,
        declarationAccepted: body.declarationAccepted,
        answers: body.answers,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  };

  getBySessionToken = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { token } = req.params as PublicTokenParam;
      const result = await this.deps.getPublicSurveyUseCase.execute({
        via: 'SESSION_LINK',
        token,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  respondBySessionToken = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const { token } = req.params as PublicTokenParam;
      const body = req.body as SubmitSessionResponseRequest;
      const result = await this.deps.respondBySessionLinkUseCase.execute({
        token,
        declarationAccepted: body.declarationAccepted,
        respondent: body.respondent,
        answers: body.answers,
      });
      res.setHeader('Cache-Control', 'no-store');
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  };
}
