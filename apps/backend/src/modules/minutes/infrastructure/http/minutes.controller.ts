import type { SessionIdParam } from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { GenerateMinutesUseCase } from '../../application/generate-minutes.js';

export interface MinutesControllerDependencies {
  readonly generateMinutesUseCase: GenerateMinutesUseCase;
}

/** Controlador del acta de sesión (HU-042): `/sessions/:id/minutes`. */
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
}
