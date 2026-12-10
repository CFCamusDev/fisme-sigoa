import { dashboardResponseSchema, type DashboardQueryDto } from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { GetDashboardUseCase } from '../../application/get-dashboard.js';

export interface DashboardControllerDependencies {
  readonly getDashboardUseCase: GetDashboardUseCase;
}

export class DashboardController {
  private readonly getDashboardUseCase: GetDashboardUseCase;

  constructor(deps: DashboardControllerDependencies) {
    this.getDashboardUseCase = deps.getDashboardUseCase;
  }

  getDashboard: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { query } = getValidated<unknown, unknown, DashboardQueryDto>(res);

      const result = await this.getDashboardUseCase.execute({
        actorId,
        semester: query.semester,
        upcomingDays: query.upcomingDays,
        meta: { method: req.method, route: '/dashboard' },
      });

      res
        .setHeader('Cache-Control', 'no-store')
        .status(200)
        .json(dashboardResponseSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };
}
