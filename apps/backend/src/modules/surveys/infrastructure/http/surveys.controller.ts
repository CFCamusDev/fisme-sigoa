import type {
  CloseSurveyRequest,
  CreateSurveyRequest,
  InvitationIdParam,
  ListSurveyInvitationsQuery,
  ReorderSurveyRequest,
  SessionIdParam,
  SetSessionLinkRequest,
  SurveyIdParam,
  SurveyQuestionIdParam,
  UpdateSurveyQuestionRequest,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { CloseSurveyUseCase } from '../../application/close-survey.js';
import type { CreateSurveyFromTemplateUseCase } from '../../application/create-survey-from-template.js';
import type { EditSurveyQuestionUseCase } from '../../application/edit-survey-question.js';
import type { ListSessionSurveysUseCase } from '../../application/list-session-surveys.js';
import type { CalculateSurveyResultsUseCase } from '../../application/calculate-survey-results.js';
import type { GetSurveyParticipationUseCase } from '../../application/get-survey-participation.js';
import type { ListSurveyInvitationsUseCase } from '../../application/list-survey-invitations.js';
import type { PublishSurveyUseCase } from '../../application/publish-survey.js';
import type { ReorderSurveyQuestionsUseCase } from '../../application/reorder-survey-questions.js';
import type { ResendPendingInvitationsUseCase } from '../../application/resend-pending-invitations.js';
import type { RevokeInvitationUseCase } from '../../application/revoke-invitation.js';
import type { SendInvitationsUseCase } from '../../application/send-invitations.js';
import type { SetSessionLinkUseCase } from '../../application/set-session-link.js';

export interface SurveysControllerDependencies {
  readonly createSurveyFromTemplateUseCase: CreateSurveyFromTemplateUseCase;
  readonly listSessionSurveysUseCase: ListSessionSurveysUseCase;
  readonly editSurveyQuestionUseCase: EditSurveyQuestionUseCase;
  readonly reorderSurveyQuestionsUseCase: ReorderSurveyQuestionsUseCase;
  readonly publishSurveyUseCase: PublishSurveyUseCase;
  readonly closeSurveyUseCase: CloseSurveyUseCase;
  readonly setSessionLinkUseCase?: SetSessionLinkUseCase;
  readonly sendInvitationsUseCase?: SendInvitationsUseCase;
  readonly resendPendingInvitationsUseCase?: ResendPendingInvitationsUseCase;
  readonly revokeInvitationUseCase?: RevokeInvitationUseCase;
  readonly listSurveyInvitationsUseCase?: ListSurveyInvitationsUseCase;
  readonly getSurveyParticipationUseCase?: GetSurveyParticipationUseCase;
  readonly calculateSurveyResultsUseCase?: CalculateSurveyResultsUseCase;
}

/** HTTP controller for `/sessions/:id/surveys`, `/survey-questions/:id` and `/surveys/:id/*` (HU-034, HU-035, HU-036). */
export class SurveysController {
  private readonly createSurveyFromTemplateUseCase: CreateSurveyFromTemplateUseCase;
  private readonly listSessionSurveysUseCase: ListSessionSurveysUseCase;
  private readonly editSurveyQuestionUseCase: EditSurveyQuestionUseCase;
  private readonly reorderSurveyQuestionsUseCase: ReorderSurveyQuestionsUseCase;
  private readonly publishSurveyUseCase: PublishSurveyUseCase;
  private readonly closeSurveyUseCase: CloseSurveyUseCase;
  private readonly setSessionLinkUseCase?: SetSessionLinkUseCase;
  private readonly sendInvitationsUseCase?: SendInvitationsUseCase;
  private readonly resendPendingInvitationsUseCase?: ResendPendingInvitationsUseCase;
  private readonly revokeInvitationUseCase?: RevokeInvitationUseCase;
  private readonly listSurveyInvitationsUseCase?: ListSurveyInvitationsUseCase;
  private readonly getSurveyParticipationUseCase?: GetSurveyParticipationUseCase;
  private readonly calculateSurveyResultsUseCase?: CalculateSurveyResultsUseCase;

  constructor(deps: SurveysControllerDependencies) {
    this.createSurveyFromTemplateUseCase = deps.createSurveyFromTemplateUseCase;
    this.listSessionSurveysUseCase = deps.listSessionSurveysUseCase;
    this.editSurveyQuestionUseCase = deps.editSurveyQuestionUseCase;
    this.reorderSurveyQuestionsUseCase = deps.reorderSurveyQuestionsUseCase;
    this.publishSurveyUseCase = deps.publishSurveyUseCase;
    this.closeSurveyUseCase = deps.closeSurveyUseCase;
    this.setSessionLinkUseCase = deps.setSessionLinkUseCase;
    this.sendInvitationsUseCase = deps.sendInvitationsUseCase;
    this.resendPendingInvitationsUseCase = deps.resendPendingInvitationsUseCase;
    this.revokeInvitationUseCase = deps.revokeInvitationUseCase;
    this.listSurveyInvitationsUseCase = deps.listSurveyInvitationsUseCase;
    this.getSurveyParticipationUseCase = deps.getSurveyParticipationUseCase;
    this.calculateSurveyResultsUseCase = deps.calculateSurveyResultsUseCase;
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

  reorderSurvey: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { id: surveyId } = getValidated(res).params as SurveyIdParam;
      const body = getValidated(res).body as ReorderSurveyRequest;

      const response = await this.reorderSurveyQuestionsUseCase.execute({
        surveyId,
        sections: body.sections,
        actorId,
      });

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  publishSurvey: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { id: surveyId } = getValidated(res).params as SurveyIdParam;

      const response = await this.publishSurveyUseCase.execute({
        surveyId,
        actorId,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  closeSurvey: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { id: surveyId } = getValidated(res).params as SurveyIdParam;
      const body = getValidated(res).body as CloseSurveyRequest;

      const response = await this.closeSurveyUseCase.execute({
        surveyId,
        reason: body.reason,
        actorId,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  setSessionLink: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const validated = getValidated(res);
      const { id: surveyId } = validated.params as SurveyIdParam;
      const { enabled } = validated.body as SetSessionLinkRequest;

      const response = await this.setSessionLinkUseCase!.execute({
        surveyId,
        enabled,
        actorId,
      });

      // The response carries a secret URL: it must never be cached.
      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  sendInvitations: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { id: surveyId } = getValidated(res).params as SurveyIdParam;

      const response = await this.sendInvitationsUseCase!.execute({
        surveyId,
        actorId,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  resendInvitations: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { id: surveyId } = getValidated(res).params as SurveyIdParam;

      const response = await this.resendPendingInvitationsUseCase!.execute({
        surveyId,
        actorId,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  revokeInvitation: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { id: invitationId } = getValidated(res).params as InvitationIdParam;

      const response = await this.revokeInvitationUseCase!.execute({
        invitationId,
        actorId,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  listSurveyInvitations: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { id: surveyId } = getValidated(res).params as SurveyIdParam;
      const query = getValidated(res).query as ListSurveyInvitationsQuery;

      const response = await this.listSurveyInvitationsUseCase!.execute({
        surveyId,
        page: query.page,
        pageSize: query.pageSize,
        status: query.status,
        actorId,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  getSurveyParticipation: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { id: surveyId } = getValidated(res).params as SurveyIdParam;

      const response = await this.getSurveyParticipationUseCase!.execute({ surveyId, actorId });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  getSurveyResults: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { id: surveyId } = getValidated(res).params as SurveyIdParam;

      const response = await this.calculateSurveyResultsUseCase!.execute({ surveyId, actorId });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };
}
