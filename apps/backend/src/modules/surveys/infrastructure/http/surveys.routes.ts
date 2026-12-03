import {
  closeSurveyRequestSchema,
  createSurveyRequestSchema,
  invitationIdParamSchema,
  listSessionSurveysQuerySchema,
  listSurveyInvitationsQuerySchema,
  publishSurveyRequestSchema,
  reorderSurveyRequestSchema,
  resendInvitationsRequestSchema,
  revokeInvitationRequestSchema,
  sendInvitationsRequestSchema,
  setSessionLinkRequestSchema,
  sessionIdParamSchema,
  surveyIdParamSchema,
  surveyParticipationQuerySchema,
  surveyResultsQuerySchema,
  surveyQuestionIdParamSchema,
  updateSurveyQuestionRequestSchema,
} from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { SurveysController } from './surveys.controller.js';

export type SurveyRoutePermissionScope = 'GLOBAL' | 'OWN';

export interface SurveysRouterDependencies {
  readonly controller: SurveysController;
  readonly authenticate: RequestHandler;
  readonly requirePermission: (
    permission: string,
    scope?: SurveyRoutePermissionScope,
  ) => RequestHandler;
}

export function createSessionSurveysRouter(deps: SurveysRouterDependencies): Router {
  const router = Router();

  // GET /sessions/:id/surveys (HU-034, T-034-15 D11, RF-034, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id/surveys',
    deps.authenticate,
    deps.requirePermission('encuesta.ver', 'GLOBAL'),
    validateRequest({
      params: sessionIdParamSchema,
      query: listSessionSurveysQuerySchema,
    }),
    deps.controller.listSessionSurveys,
  );

  // POST /sessions/:id/surveys (HU-034, T-034-15, RF-034, RS-002, RNF-008, RNF-009)
  router.post(
    '/:id/surveys',
    deps.authenticate,
    deps.requirePermission('encuesta.editar', 'GLOBAL'),
    validateRequest({
      params: sessionIdParamSchema,
      body: createSurveyRequestSchema,
    }),
    deps.controller.createSurvey,
  );

  return router;
}

export function createSurveyQuestionsRouter(deps: SurveysRouterDependencies): Router {
  const router = Router();

  // PATCH /survey-questions/:id (HU-034, T-034-16, RF-034, RS-002, RNF-008, RNF-009)
  router.patch(
    '/:id',
    deps.authenticate,
    deps.requirePermission('encuesta.editar', 'GLOBAL'),
    validateRequest({
      params: surveyQuestionIdParamSchema,
      body: updateSurveyQuestionRequestSchema,
    }),
    deps.controller.editSurveyQuestion,
  );

  return router;
}

export function createSurveysRouter(deps: SurveysRouterDependencies): Router {
  const router = Router();

  // PUT /surveys/:id/order (HU-034, T-034-17, RF-034, RS-002, RNF-008, RNF-009)
  router.put(
    '/:id/order',
    deps.authenticate,
    deps.requirePermission('encuesta.editar', 'GLOBAL'),
    validateRequest({
      params: surveyIdParamSchema,
      body: reorderSurveyRequestSchema,
    }),
    deps.controller.reorderSurvey,
  );

  // POST /surveys/:id/publish (HU-035, T-035-05, RF-035, RS-002, RNF-008, RNF-009)
  router.post(
    '/:id/publish',
    deps.authenticate,
    deps.requirePermission('encuesta.publicar', 'GLOBAL'),
    validateRequest({
      params: surveyIdParamSchema,
      body: publishSurveyRequestSchema,
    }),
    deps.controller.publishSurvey,
  );

  // POST /surveys/:id/close (HU-035, T-035-06, RF-035, RS-002, RNF-008, RNF-009)
  router.post(
    '/:id/close',
    deps.authenticate,
    deps.requirePermission('encuesta.cerrar', 'GLOBAL'),
    validateRequest({
      params: surveyIdParamSchema,
      body: closeSurveyRequestSchema,
    }),
    deps.controller.closeSurvey,
  );

  // POST /surveys/:id/session-link (HU-037, T-037-03, RF-037, RS-002, RNF-008, RNF-009)
  router.post(
    '/:id/session-link',
    deps.authenticate,
    deps.requirePermission('encuesta.publicar', 'GLOBAL'),
    validateRequest({
      params: surveyIdParamSchema,
      body: setSessionLinkRequestSchema,
    }),
    deps.controller.setSessionLink,
  );

  // POST /surveys/:id/invitations (HU-036, T-036-11, RF-036, RS-002, RNF-008, RNF-009)
  router.post(
    '/:id/invitations',
    deps.authenticate,
    deps.requirePermission('invitacion.enviar', 'GLOBAL'),
    validateRequest({
      params: surveyIdParamSchema,
      body: sendInvitationsRequestSchema,
    }),
    deps.controller.sendInvitations,
  );

  // POST /surveys/:id/invitations/resend (HU-036, T-036-12, RF-036, RS-002, RNF-008, RNF-009)
  router.post(
    '/:id/invitations/resend',
    deps.authenticate,
    deps.requirePermission('invitacion.reenviar', 'GLOBAL'),
    validateRequest({
      params: surveyIdParamSchema,
      body: resendInvitationsRequestSchema,
    }),
    deps.controller.resendInvitations,
  );

  // GET /surveys/:id/invitations (HU-036, T-036-14, RF-036, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id/invitations',
    deps.authenticate,
    deps.requirePermission('encuesta.ver', 'GLOBAL'),
    validateRequest({
      params: surveyIdParamSchema,
      query: listSurveyInvitationsQuerySchema,
    }),
    deps.controller.listSurveyInvitations,
  );

  // GET /surveys/:id/participation (HU-039, T-039-03, RF-039, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id/participation',
    deps.authenticate,
    deps.requirePermission('encuesta.ver', 'GLOBAL'),
    validateRequest({
      params: surveyIdParamSchema,
      query: surveyParticipationQuerySchema,
    }),
    deps.controller.getSurveyParticipation,
  );

  // GET /surveys/:id/results (HU-040, T-040-04, RF-040, RS-002, RNF-008, RNF-009)
  router.get(
    '/:id/results',
    deps.authenticate,
    deps.requirePermission('encuesta.ver', 'GLOBAL'),
    validateRequest({
      params: surveyIdParamSchema,
      query: surveyResultsQuerySchema,
    }),
    deps.controller.getSurveyResults,
  );

  return router;
}

export function createInvitationsRouter(deps: SurveysRouterDependencies): Router {
  const router = Router();

  // POST /invitations/:id/revoke (HU-036, T-036-13, RF-036, RS-002, RNF-008, RNF-009)
  router.post(
    '/:id/revoke',
    deps.authenticate,
    deps.requirePermission('invitacion.revocar', 'GLOBAL'),
    validateRequest({
      params: invitationIdParamSchema,
      body: revokeInvitationRequestSchema,
    }),
    deps.controller.revokeInvitation,
  );

  return router;
}
