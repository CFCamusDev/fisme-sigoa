import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { validateRequest } from '../../../../shared/middleware/validate-request.js';
import type { OnboardingProgressController } from './onboarding-progress.controller.js';

export interface OnboardingProgressRouterDependencies {
  readonly controller: OnboardingProgressController;
  readonly authenticate: RequestHandler;
}

/** Sin parámetros: cualquier query se rechaza con 400. */
const noQuerySchema = z.object({}).strict();

export function createOnboardingProgressRouter(deps: OnboardingProgressRouterDependencies): Router {
  const router = Router();

  // GET /me/onboarding-progress (HU-095, D6). Solo autenticación: el filtro es por los permisos y
  // el alcance del propio actor, por eso no hay código de permiso ni 403.
  router.get(
    '/onboarding-progress',
    deps.authenticate,
    validateRequest({ query: noQuerySchema }),
    deps.controller.getProgress,
  );

  return router;
}
