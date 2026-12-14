import type {
  CorrectMinutesBody,
  DownloadMinutesPdfParams,
  EditMinutesBody,
  MinutesIdParam,
  ReturnMinutesToDraftBody,
  SessionIdParam,
  SignMinutesQuery,
  SubmitMinutesForReviewBody,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { ValidationError } from '../../../../shared/errors/app-error.js';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { CorrectMinutesUseCase } from '../../application/correct-minutes.js';
import type { DownloadMinutesPdfUseCase } from '../../application/download-minutes-pdf.js';
import type { DownloadMinutesSignedPdfUseCase } from '../../application/download-minutes-signed-pdf.js';
import type { EditMinutesUseCase } from '../../application/edit-minutes.js';
import type { GenerateMinutesUseCase } from '../../application/generate-minutes.js';
import type { GetMinutesByIdUseCase } from '../../application/get-minutes-by-id.js';
import type { GetSessionMinutesUseCase } from '../../application/get-session-minutes.js';
import type { ReturnMinutesToDraftUseCase } from '../../application/return-minutes-to-draft.js';
import type { SignMinutesUseCase } from '../../application/sign-minutes.js';
import type { SubmitMinutesForReviewUseCase } from '../../application/submit-minutes-for-review.js';

export interface MinutesControllerDependencies {
  readonly generateMinutesUseCase: GenerateMinutesUseCase;
  readonly getSessionMinutesUseCase: GetSessionMinutesUseCase;
  readonly editMinutesUseCase: EditMinutesUseCase;
  readonly submitMinutesForReviewUseCase: SubmitMinutesForReviewUseCase;
  readonly returnMinutesToDraftUseCase: ReturnMinutesToDraftUseCase;
  readonly signMinutesUseCase: SignMinutesUseCase;
  readonly correctMinutesUseCase: CorrectMinutesUseCase;
  readonly getMinutesByIdUseCase: GetMinutesByIdUseCase;
  readonly downloadMinutesPdfUseCase: DownloadMinutesPdfUseCase;
  readonly downloadMinutesSignedPdfUseCase: DownloadMinutesSignedPdfUseCase;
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

  signMinutes: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, query } = getValidated<unknown, MinutesIdParam, SignMinutesQuery>(res);

      // Sin cuerpo o con otro `Content-Type`, `express.raw` no produce un Buffer.
      const content: unknown = req.body;
      if (!Buffer.isBuffer(content) || content.length === 0) {
        throw new ValidationError(
          'Envía el PDF firmado como cuerpo de la solicitud (máximo 10 MB).',
        );
      }
      const mimeType = (req.headers['content-type'] ?? '').split(';')[0]?.trim() ?? '';

      const response = await this.deps.signMinutesUseCase.execute({
        actorId,
        ip,
        minutesId: params.id,
        expectedUpdatedAt: new Date(query.expectedUpdatedAt),
        content,
        mimeType,
      });

      res.setHeader('Cache-Control', 'no-store').status(201).json(response);
    } catch (error) {
      next(error);
    }
  };

  correctMinutes: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { body, params } = getValidated<CorrectMinutesBody, MinutesIdParam>(res);

      const response = await this.deps.correctMinutesUseCase.execute({
        actorId,
        ip,
        minutesId: params.id,
        reason: body.reason,
      });

      res.setHeader('Cache-Control', 'no-store').status(201).json(response);
    } catch (error) {
      next(error);
    }
  };

  getMinutesById: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params } = getValidated<unknown, MinutesIdParam>(res);

      const response = await this.deps.getMinutesByIdUseCase.execute({
        actorId,
        minutesId: params.id,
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

  downloadMinutesPdf: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params } = getValidated<unknown, DownloadMinutesPdfParams>(res);

      const result = await this.deps.downloadMinutesPdfUseCase.execute({
        actorId,
        ip,
        minutesId: params.id,
      });

      res
        .setHeader('Content-Type', 'application/pdf')
        .setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`)
        .setHeader('Cache-Control', 'no-store')
        .status(200)
        .send(result.pdf);
    } catch (error) {
      next(error);
    }
  };

  downloadMinutesSignedPdf: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params } = getValidated<unknown, DownloadMinutesPdfParams>(res);

      const result = await this.deps.downloadMinutesSignedPdfUseCase.execute({
        actorId,
        ip,
        minutesId: params.id,
      });

      res
        .setHeader('Content-Type', 'application/pdf')
        .setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`)
        .setHeader('Cache-Control', 'no-store')
        .status(200)
        .send(result.pdf);
    } catch (error) {
      next(error);
    }
  };
}
