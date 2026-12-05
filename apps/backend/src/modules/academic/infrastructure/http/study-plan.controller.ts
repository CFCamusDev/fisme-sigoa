import type {
  MarkStudyPlanCurrentRequest,
  RegisterStudyPlanRequest,
  StudyPlanIdParams,
  StudyPlanListQuery,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { ListStudyPlansUseCase } from '../../application/list-study-plans.js';
import type { MarkStudyPlanCurrentUseCase } from '../../application/mark-study-plan-current.js';
import type { RegisterStudyPlanUseCase } from '../../application/register-study-plan.js';

export interface StudyPlanControllerDependencies {
  readonly registerStudyPlanUseCase: RegisterStudyPlanUseCase;
  readonly markStudyPlanCurrentUseCase: MarkStudyPlanCurrentUseCase;
  readonly listStudyPlansUseCase: ListStudyPlansUseCase;
}

/** Controlador HTTP para `/study-plans` (HU-049, RF-049). */
export class StudyPlanController {
  private readonly registerStudyPlanUseCase: RegisterStudyPlanUseCase;
  private readonly markStudyPlanCurrentUseCase: MarkStudyPlanCurrentUseCase;
  private readonly listStudyPlansUseCase: ListStudyPlansUseCase;

  constructor(deps: StudyPlanControllerDependencies) {
    this.registerStudyPlanUseCase = deps.registerStudyPlanUseCase;
    this.markStudyPlanCurrentUseCase = deps.markStudyPlanCurrentUseCase;
    this.listStudyPlansUseCase = deps.listStudyPlansUseCase;
  }

  registerStudyPlan: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { body } = getValidated<RegisterStudyPlanRequest>(res);

      const response = await this.registerStudyPlanUseCase.execute({
        ...body,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(201).json(response);
    } catch (error) {
      next(error);
    }
  };

  listStudyPlans: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { query } = getValidated<unknown, unknown, StudyPlanListQuery>(res);

      const response = await this.listStudyPlansUseCase.execute({
        actorId,
        page: query.page,
        pageSize: query.pageSize,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  markStudyPlanCurrent: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params } = getValidated<MarkStudyPlanCurrentRequest, StudyPlanIdParams>(res);

      const response = await this.markStudyPlanCurrentUseCase.execute({
        studyPlanId: params.id,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };
}
