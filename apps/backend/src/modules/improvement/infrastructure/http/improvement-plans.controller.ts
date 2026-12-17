import {
  improvementPlanDetailSchema,
  improvementPlanSchema,
  listImprovementPlansResponseSchema,
  type CreateImprovementPlanRequestDto,
  type ListImprovementPlansQueryDto,
  type SubmitImprovementPlanRequestDto,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { CloseImprovementPlanUseCase } from '../../application/close-improvement-plan.js';
import type { CreateImprovementPlanUseCase } from '../../application/create-improvement-plan.js';
import type { ExportImprovementPlanAnnexUseCase } from '../../application/export-improvement-plan-annex.js';
import type { GetImprovementPlanUseCase } from '../../application/get-improvement-plan.js';
import type { ListImprovementPlansUseCase } from '../../application/list-improvement-plans.js';
import type { SubmitImprovementPlanForApprovalUseCase } from '../../application/submit-improvement-plan.js';

export interface ImprovementPlansControllerDependencies {
  readonly createImprovementPlanUseCase: CreateImprovementPlanUseCase;
  readonly submitImprovementPlanForApprovalUseCase: SubmitImprovementPlanForApprovalUseCase;
  readonly closeImprovementPlanUseCase: CloseImprovementPlanUseCase;
  readonly listImprovementPlansUseCase: ListImprovementPlansUseCase;
  readonly getImprovementPlanUseCase: GetImprovementPlanUseCase;
  readonly exportImprovementPlanAnnexUseCase: ExportImprovementPlanAnnexUseCase;
}

const ROUTE = '/improvement-plans';

export class ImprovementPlansController {
  private readonly createImprovementPlanUseCase: CreateImprovementPlanUseCase;

  private readonly submitImprovementPlanForApprovalUseCase: SubmitImprovementPlanForApprovalUseCase;

  private readonly closeImprovementPlanUseCase: CloseImprovementPlanUseCase;

  private readonly listImprovementPlansUseCase: ListImprovementPlansUseCase;

  private readonly getImprovementPlanUseCase: GetImprovementPlanUseCase;

  private readonly exportImprovementPlanAnnexUseCase: ExportImprovementPlanAnnexUseCase;

  constructor(deps: ImprovementPlansControllerDependencies) {
    this.createImprovementPlanUseCase = deps.createImprovementPlanUseCase;
    this.submitImprovementPlanForApprovalUseCase = deps.submitImprovementPlanForApprovalUseCase;
    this.closeImprovementPlanUseCase = deps.closeImprovementPlanUseCase;
    this.listImprovementPlansUseCase = deps.listImprovementPlansUseCase;
    this.getImprovementPlanUseCase = deps.getImprovementPlanUseCase;
    this.exportImprovementPlanAnnexUseCase = deps.exportImprovementPlanAnnexUseCase;
  }

  createImprovementPlan: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { body } = getValidated<CreateImprovementPlanRequestDto>(res);

      const result = await this.createImprovementPlanUseCase.execute({
        year: body.year,
        actionIds: body.actionIds,
        actorId,
        ip,
        meta: { method: req.method, route: ROUTE },
      });

      res
        .setHeader('Cache-Control', 'no-store')
        .status(201)
        .json(improvementPlanSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };

  submitImprovementPlanForApproval: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<SubmitImprovementPlanRequestDto, { id: string }>(res);

      const result = await this.submitImprovementPlanForApprovalUseCase.execute({
        planId: params.id,
        resolutionId: body.resolutionId,
        actorId,
        ip,
        meta: { method: req.method, route: `${ROUTE}/:id/approval` },
      });

      res
        .setHeader('Cache-Control', 'no-store')
        .status(200)
        .json(improvementPlanSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };

  closeImprovementPlan: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params } = getValidated<unknown, { id: string }>(res);

      const result = await this.closeImprovementPlanUseCase.execute({
        planId: params.id,
        actorId,
        ip,
        meta: { method: req.method, route: `${ROUTE}/:id/close` },
      });

      res
        .setHeader('Cache-Control', 'no-store')
        .status(200)
        .json(improvementPlanSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };

  listImprovementPlans: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { query } = getValidated<unknown, unknown, ListImprovementPlansQueryDto>(res);

      const result = await this.listImprovementPlansUseCase.execute({
        page: query.page,
        pageSize: query.pageSize,
        year: query.year,
        status: query.status,
        actorId,
        meta: { method: req.method, route: ROUTE },
      });

      res
        .setHeader('Cache-Control', 'no-store')
        .status(200)
        .json(listImprovementPlansResponseSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };

  getImprovementPlan: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params } = getValidated<unknown, { id: string }>(res);

      const result = await this.getImprovementPlanUseCase.execute({
        planId: params.id,
        actorId,
        meta: { method: req.method, route: `${ROUTE}/:id` },
      });

      res
        .setHeader('Cache-Control', 'no-store')
        .status(200)
        .json(improvementPlanDetailSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };

  exportImprovementPlanAnnex: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params } = getValidated<unknown, { id: string }>(res);

      const result = await this.exportImprovementPlanAnnexUseCase.execute({
        planId: params.id,
        actorId,
        ip,
        meta: { method: req.method, route: `${ROUTE}/:id/annex-4/pdf` },
      });

      res
        .setHeader('Content-Type', 'application/pdf')
        .setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`)
        .setHeader('Cache-Control', 'no-store')
        .status(200)
        .send(result.pdf);
    } catch (error) {
      next(error);
    }
  };
}
