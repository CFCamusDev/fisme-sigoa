import { onboardingProgressResponseSchema } from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import type { GetOnboardingProgressUseCase } from '../../application/get-onboarding-progress.js';

export interface OnboardingProgressControllerDependencies {
  readonly getOnboardingProgressUseCase: GetOnboardingProgressUseCase;
}

export class OnboardingProgressController {
  private readonly getOnboardingProgressUseCase: GetOnboardingProgressUseCase;

  constructor(deps: OnboardingProgressControllerDependencies) {
    this.getOnboardingProgressUseCase = deps.getOnboardingProgressUseCase;
  }

  getProgress: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const result = await this.getOnboardingProgressUseCase.execute({ actorId });

      // La respuesta se parsea antes de enviarse: un DTO desalineado falla aquí, no en el cliente.
      res
        .setHeader('Cache-Control', 'no-store')
        .status(200)
        .json(onboardingProgressResponseSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };
}
