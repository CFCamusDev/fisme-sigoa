import type {
  EditMinutesBody,
  MinutesIdParam,
  ReturnMinutesToDraftBody,
  SessionIdParam,
  SubmitMinutesForReviewBody,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { EditMinutesUseCase } from '../../application/edit-minutes.js';
import type { GenerateMinutesUseCase } from '../../application/generate-minutes.js';
import type { GetSessionMinutesUseCase } from '../../application/get-session-minutes.js';
import type { ReturnMinutesToDraftUseCase } from '../../application/return-minutes-to-draft.js';
import type { SubmitMinutesForReviewUseCase } from '../../application/submit-minutes-for-review.js';

export interface MinutesControllerDependencies {
  readonly generateMinutesUseCase: GenerateMinutesUseCase;
  readonly getSessionMinutesUseCase: GetSessionMinutesUseCase;
  readonly editMinutesUseCase: EditMinutesUseCase;
  readonly submitMinutesForReviewUseCase: SubmitMinutesForReviewUseCase;
  readonly returnMinutesToDraftUseCase: ReturnMinutesToDraftUseCase;
}

/** Controlador del acta de sesión (HU-042): `/sessions/:id/minutes`; edición en `/minutes/:id` (HU-043). */
export class MinutesController {
  constructor(private readonly deps: MinutesControllerDependencies) {}

  generateMinutes: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params } = getValidated<unknown, SessionIdParam>(res);

      const response = await this.deps.generateMinutesUseCase.execute({
        actorId,
        ip,
        sessionId: params.id,
      });

      res.setHeader('Cache-Control', 'no-store').status(201).json(response);
    } catch (error) {
      next(error);
    }
  };

  editMinutes: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { body, params } = getValidated<EditMinutesBody, MinutesIdParam>(res);

      const response = await this.deps.editMinutesUseCase.execute({
        actorId,
        ip,
        minutesId: params.id,
        expectedUpdatedAt: new Date(body.expectedUpdatedAt),
        agenda: body.agenda,
        contributions: body.contributions,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  submitForReview: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { body, params } = getValidated<SubmitMinutesForReviewBody, MinutesIdParam>(res);

      const response = await this.deps.submitMinutesForReviewUseCase.execute({
        actorId,
        ip,
        minutesId: params.id,
        expectedUpdatedAt: new Date(body.expectedUpdatedAt),
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  returnToDraft: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { body, params } = getValidated<ReturnMinutesToDraftBody, MinutesIdParam>(res);

      const response = await this.deps.returnMinutesToDraftUseCase.execute({
        actorId,
        ip,
        minutesId: params.id,
        expectedUpdatedAt: new Date(body.expectedUpdatedAt),
        comment: body.comment,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  getMinutes: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params } = getValidated<unknown, SessionIdParam>(res);

      const response = await this.deps.getSessionMinutesUseCase.execute({
        actorId,
        sessionId: params.id,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };
}
