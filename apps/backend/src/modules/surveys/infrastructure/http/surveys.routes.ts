import {
  createSurveyRequestSchema,
  listSessionSurveysQuerySchema,
  sessionIdParamSchema,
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
