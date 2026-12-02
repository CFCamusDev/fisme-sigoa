import {
  publicTokenParamSchema,
  submitInvitationResponseRequestSchema,
  submitSessionResponseRequestSchema,
} from '@sigoa/shared';
import { Router, type RequestHandler } from 'express';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { PublicSurveysController } from './public-surveys.controller.js';

export interface PublicSurveysRouterDependencies {
  readonly controller: PublicSurveysController;
  readonly rateLimiter?: RequestHandler;
}

export function createPublicSurveysRouter(deps: PublicSurveysRouterDependencies): Router {
  const router = Router();

  if (deps.rateLimiter) {
    router.use(deps.rateLimiter);
  }

  // GET /public/surveys/:token (HU-038, T-038-11, RF-038, RS-002, RNF-007, RNF-008)
  router.get(
    '/surveys/:token',
    validateRequest({ params: publicTokenParamSchema }),
    deps.controller.getByInvitationToken,
  );

  // POST /public/surveys/:token/responses (HU-038, T-038-12, RF-038, RS-002, RNF-007, RNF-008)
  router.post(
    '/surveys/:token/responses',
    validateRequest({
      params: publicTokenParamSchema,
      body: submitInvitationResponseRequestSchema,
    }),
    deps.controller.respondByInvitationToken,
  );

  // GET /public/session-surveys/:token (HU-038, T-038-13, RF-038, RS-002, RNF-007, RNF-008)
  router.get(
    '/session-surveys/:token',
    validateRequest({ params: publicTokenParamSchema }),
    deps.controller.getBySessionToken,
  );

  // POST /public/session-surveys/:token/responses (HU-038, T-038-14, RF-038, RS-002, RNF-007, RNF-008)
  router.post(
    '/session-surveys/:token/responses',
    validateRequest({
      params: publicTokenParamSchema,
      body: submitSessionResponseRequestSchema,
    }),
    deps.controller.respondBySessionToken,
  );

  return router;
}
