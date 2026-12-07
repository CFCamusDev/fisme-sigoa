import type {
  ApprovePlanAssessmentRequest,
  GetPlanAssessmentQueryDto,
  OpenPlanAssessmentRequest,
  PlanAssessmentParams,
  SavePlanAssessmentItemsRequest,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { ApprovePlanAssessmentUseCase } from '../../application/approve-plan-assessment.js';
import type { GetPlanAssessmentUseCase } from '../../application/get-plan-assessment.js';
import type { OpenPlanAssessmentUseCase } from '../../application/open-plan-assessment.js';
import type { SavePlanAssessmentItemsUseCase } from '../../application/save-plan-assessment-items.js';

export interface PlanAssessmentControllerDependencies {
  readonly getPlanAssessmentUseCase: GetPlanAssessmentUseCase;
  readonly openPlanAssessmentUseCase: OpenPlanAssessmentUseCase;
  readonly savePlanAssessmentItemsUseCase: SavePlanAssessmentItemsUseCase;
  readonly approvePlanAssessmentUseCase: ApprovePlanAssessmentUseCase;
}

/** Controlador HTTP para `/plan-assessments` (HU-054, RF-054). */
export class PlanAssessmentController {
  private readonly getPlanAssessmentUseCase: GetPlanAssessmentUseCase;
  private readonly openPlanAssessmentUseCase: OpenPlanAssessmentUseCase;
  private readonly savePlanAssessmentItemsUseCase: SavePlanAssessmentItemsUseCase;
  private readonly approvePlanAssessmentUseCase: ApprovePlanAssessmentUseCase;

  constructor(deps: PlanAssessmentControllerDependencies) {
    this.getPlanAssessmentUseCase = deps.getPlanAssessmentUseCase;
    this.openPlanAssessmentUseCase = deps.openPlanAssessmentUseCase;
    this.savePlanAssessmentItemsUseCase = deps.savePlanAssessmentItemsUseCase;
    this.approvePlanAssessmentUseCase = deps.approvePlanAssessmentUseCase;
  }

  getPlanAssessment: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { query } = getValidated<unknown, unknown, GetPlanAssessmentQueryDto>(res);

      const response = await this.getPlanAssessmentUseCase.execute({
        executionId: query.executionId,
        actorId,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  openPlanAssessment: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { body } = getValidated<OpenPlanAssessmentRequest>(res);

      const response = await this.openPlanAssessmentUseCase.execute({
        executionId: body.executionId,
        actorId,
        ip,
      });

      res
        .setHeader('Cache-Control', 'no-store')
        .status(response.created ? 201 : 200)
        .json(response);
    } catch (error) {
      next(error);
    }
  };

  savePlanAssessmentItems: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<SavePlanAssessmentItemsRequest, PlanAssessmentParams>(
        res,
      );

      const response = await this.savePlanAssessmentItemsUseCase.execute({
        planId: params.id,
        attributeId: body.attributeId,
        items: body.items,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  approvePlanAssessment: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params } = getValidated<ApprovePlanAssessmentRequest, PlanAssessmentParams>(res);

      const response = await this.approvePlanAssessmentUseCase.execute({
        planId: params.id,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };
}
