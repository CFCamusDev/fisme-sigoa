import {
  advanceImprovementActionResponseSchema,
  evaluateActionImpactResponseSchema,
  improvementActionDetailSchema,
  listImprovementActionsResponseSchema,
  registerActionFollowUpResponseSchema,
  registerActionReportResponseSchema,
  registerImprovementActionResponseSchema,
  type EvaluateActionImpactRequestDto,
  type ImprovementActionIdParamDto,
  type ListImprovementActionsQueryDto,
  type RegisterActionFollowUpRequestDto,
  type RegisterActionReportRequestDto,
  type RegisterImprovementActionRequestDto,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { AdvanceImprovementActionUseCase } from '../../application/advance-improvement-action.js';
import type { EvaluateActionImpactUseCase } from '../../application/evaluate-action-impact.js';
import type { RegisterActionReportUseCase } from '../../application/register-action-report.js';
import type { RegisterActionFollowUpUseCase } from '../../application/register-action-follow-up.js';
import type { GetImprovementActionUseCase } from '../../application/get-improvement-action.js';
import type { ListImprovementActionsUseCase } from '../../application/list-improvement-actions.js';
import type { RegisterImprovementActionUseCase } from '../../application/register-improvement-action.js';
import type { ImprovementActionSource } from '../../domain/entities/improvement-action.js';

export interface ImprovementControllerDependencies {
  readonly registerImprovementActionUseCase: RegisterImprovementActionUseCase;
  readonly listImprovementActionsUseCase: ListImprovementActionsUseCase;
  readonly advanceImprovementActionUseCase: AdvanceImprovementActionUseCase;
  readonly registerActionFollowUpUseCase: RegisterActionFollowUpUseCase;
  readonly getImprovementActionUseCase: GetImprovementActionUseCase;
  readonly registerActionReportUseCase: RegisterActionReportUseCase;
  readonly evaluateActionImpactUseCase: EvaluateActionImpactUseCase;
}

const ROUTE = '/improvement-actions';

function toSource(body: RegisterImprovementActionRequestDto): ImprovementActionSource {
  return body.sourceType === 'ATTRIBUTE_RESULT'
    ? { type: 'ATTRIBUTE_RESULT', attributeResultId: body.attributeResultId }
    : { type: 'MINUTES', minutesId: body.minutesId };
}

export class ImprovementController {
  private readonly registerImprovementActionUseCase: RegisterImprovementActionUseCase;

  private readonly listImprovementActionsUseCase: ListImprovementActionsUseCase;

  private readonly advanceImprovementActionUseCase: AdvanceImprovementActionUseCase;

  private readonly registerActionFollowUpUseCase: RegisterActionFollowUpUseCase;

  private readonly getImprovementActionUseCase: GetImprovementActionUseCase;

  private readonly registerActionReportUseCase: RegisterActionReportUseCase;

  private readonly evaluateActionImpactUseCase: EvaluateActionImpactUseCase;

  constructor(deps: ImprovementControllerDependencies) {
    this.evaluateActionImpactUseCase = deps.evaluateActionImpactUseCase;
    this.registerActionReportUseCase = deps.registerActionReportUseCase;
    this.getImprovementActionUseCase = deps.getImprovementActionUseCase;
    this.registerActionFollowUpUseCase = deps.registerActionFollowUpUseCase;
    this.advanceImprovementActionUseCase = deps.advanceImprovementActionUseCase;
    this.registerImprovementActionUseCase = deps.registerImprovementActionUseCase;
    this.listImprovementActionsUseCase = deps.listImprovementActionsUseCase;
  }

  registerImprovementAction: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { body } = getValidated<RegisterImprovementActionRequestDto>(res);

      const result = await this.registerImprovementActionUseCase.execute({
        source: toSource(body),
        name: body.name,
        description: body.description,
        attributeIds: body.attributeIds,
        objectiveIds: body.objectiveIds,
        deadline: new Date(`${body.deadline}T00:00:00.000Z`),
        resources: body.resources,
        goals: body.goals,
        responsibleMemberId: body.responsibleMemberId,
        actorId,
        ip,
        meta: { method: req.method, route: ROUTE },
      });

      res
        .setHeader('Cache-Control', 'no-store')
        .status(201)
        .json(registerImprovementActionResponseSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };

  listImprovementActions: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { query } = getValidated<unknown, unknown, ListImprovementActionsQueryDto>(res);

      const result = await this.listImprovementActionsUseCase.execute({
        page: query.page,
        pageSize: query.pageSize,
        status: query.status,
        attributeResultId: query.attributeResultId,
        withoutPlan: query.withoutPlan,
        actorId,
        meta: { method: req.method, route: ROUTE },
      });

      // Se parsea antes de responder: un fallo de serialización no debe ocurrir tras confirmar.
      res
        .setHeader('Cache-Control', 'no-store')
        .status(200)
        .json(listImprovementActionsResponseSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };

  advanceImprovementAction: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params } = getValidated<unknown, ImprovementActionIdParamDto>(res);

      const result = await this.advanceImprovementActionUseCase.execute({
        actionId: params.id,
        actorId,
        ip,
        meta: { method: req.method, route: `${ROUTE}/:id/advance` },
      });

      // Se parsea antes de responder: un fallo de serialización no debe ocurrir tras confirmar.
      res
        .setHeader('Cache-Control', 'no-store')
        .status(200)
        .json(advanceImprovementActionResponseSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };

  registerActionFollowUp: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<
        RegisterActionFollowUpRequestDto,
        ImprovementActionIdParamDto
      >(res);

      const result = await this.registerActionFollowUpUseCase.execute({
        actionId: params.id,
        progressPercent: body.progressPercent,
        comment: body.comment,
        evidences: body.evidences,
        actorId,
        ip,
        meta: { method: req.method, route: `${ROUTE}/:id/follow-ups` },
      });

      // Se parsea antes de responder: un fallo de serialización no debe ocurrir tras confirmar.
      res
        .setHeader('Cache-Control', 'no-store')
        .status(201)
        .json(registerActionFollowUpResponseSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };

  getImprovementAction: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params } = getValidated<unknown, ImprovementActionIdParamDto>(res);

      const result = await this.getImprovementActionUseCase.execute({
        actionId: params.id,
        actorId,
        meta: { method: req.method, route: `${ROUTE}/:id` },
      });

      // Se parsea antes de responder: un fallo de serialización no debe ocurrir tras confirmar.
      res
        .setHeader('Cache-Control', 'no-store')
        .status(200)
        .json(improvementActionDetailSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };

  registerActionReport: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<
        RegisterActionReportRequestDto,
        ImprovementActionIdParamDto
      >(res);

      const result = await this.registerActionReportUseCase.execute({
        actionId: params.id,
        summary: body.summary,
        results: body.results,
        evidences: body.evidences,
        actorId,
        ip,
        meta: { method: req.method, route: `${ROUTE}/:id/report` },
      });

      // Se parsea antes de responder: un fallo de serialización no debe ocurrir tras confirmar.
      res
        .setHeader('Cache-Control', 'no-store')
        .status(201)
        .json(registerActionReportResponseSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };

  evaluateActionImpact: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<
        EvaluateActionImpactRequestDto,
        ImprovementActionIdParamDto
      >(res);

      const result = await this.evaluateActionImpactUseCase.execute({
        actionId: params.id,
        assessment: body.assessment,
        actorId,
        ip,
        meta: { method: req.method, route: `${ROUTE}/:id/impact-evaluation` },
      });

      // Se parsea antes de responder: un fallo de serialización no debe ocurrir tras confirmar.
      res
        .setHeader('Cache-Control', 'no-store')
        .status(201)
        .json(evaluateActionImpactResponseSchema.parse(result));
    } catch (error) {
      next(error);
    }
  };
}
