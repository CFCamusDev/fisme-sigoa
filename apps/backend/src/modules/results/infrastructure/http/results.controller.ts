import {
  attributeHistoryResponseSchema,
  attributeResultsResponseSchema,
  attributesBelowTargetResponseSchema,
  type AttributeHistoryParamsDto,
  type AttributeHistoryResponseDto,
  type AttributesBelowTargetQueryDto,
  type AttributesBelowTargetResponseDto,
  type AttributeResultsQueryDto,
  type AttributeResultsResponseDto,
  type RecalculateAttributeResultsRequestDto,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { CalculateAttributeResultsUseCase } from '../../application/calculate-attribute-results.js';
import type { GetAttributeHistoryUseCase } from '../../application/get-attribute-history.js';
import type { ListAttributesBelowTargetUseCase } from '../../application/list-attributes-below-target.js';
import type { RecalculateAttributeResultsUseCase } from '../../application/recalculate-attribute-results.js';

export interface ResultsControllerDependencies {
  readonly calculateAttributeResultsUseCase: CalculateAttributeResultsUseCase;
  readonly recalculateAttributeResultsUseCase: RecalculateAttributeResultsUseCase;
  readonly listAttributesBelowTargetUseCase: ListAttributesBelowTargetUseCase;
  readonly getAttributeHistoryUseCase: GetAttributeHistoryUseCase;
}

/** Se parsea antes de responder: un fallo de serialización no debe ocurrir tras confirmar. */
function toResponse(result: unknown): AttributeResultsResponseDto {
  return attributeResultsResponseSchema.parse(result);
}

export class ResultsController {
  private readonly calculateAttributeResultsUseCase: CalculateAttributeResultsUseCase;

  private readonly recalculateAttributeResultsUseCase: RecalculateAttributeResultsUseCase;

  private readonly listAttributesBelowTargetUseCase: ListAttributesBelowTargetUseCase;

  private readonly getAttributeHistoryUseCase: GetAttributeHistoryUseCase;

  constructor(deps: ResultsControllerDependencies) {
    this.calculateAttributeResultsUseCase = deps.calculateAttributeResultsUseCase;
    this.recalculateAttributeResultsUseCase = deps.recalculateAttributeResultsUseCase;
    this.listAttributesBelowTargetUseCase = deps.listAttributesBelowTargetUseCase;
    this.getAttributeHistoryUseCase = deps.getAttributeHistoryUseCase;
  }

  getAttributeResults: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { query } = getValidated<unknown, unknown, AttributeResultsQueryDto>(res);

      const result = await this.calculateAttributeResultsUseCase.execute({
        semesterCode: query.semester,
        actorId,
        ip,
        meta: { method: req.method, route: '/results/graduate-attributes' },
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(toResponse(result));
    } catch (error) {
      next(error);
    }
  };

  recalculateAttributeResults: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { body } = getValidated<RecalculateAttributeResultsRequestDto>(res);

      const result = await this.recalculateAttributeResultsUseCase.execute({
        semesterCode: body.semester,
        baseVersion: body.baseVersion,
        actorId,
        ip,
        meta: { method: req.method, route: '/results/graduate-attributes/recalculate' },
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(toResponse(result));
    } catch (error) {
      next(error);
    }
  };

  getAttributesBelowTarget: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { query } = getValidated<unknown, unknown, AttributesBelowTargetQueryDto>(res);

      const result = await this.listAttributesBelowTargetUseCase.execute({
        semesterCode: query.semester,
        actorId,
        meta: { method: req.method, route: '/results/graduate-attributes/below-target' },
      });
      // Se parsea antes de responder: un fallo de serialización no debe ocurrir tras confirmar.
      const body: AttributesBelowTargetResponseDto =
        attributesBelowTargetResponseSchema.parse(result);

      res.setHeader('Cache-Control', 'no-store').status(200).json(body);
    } catch (error) {
      next(error);
    }
  };

  getAttributeHistory: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params } = getValidated<unknown, AttributeHistoryParamsDto>(res);

      const result = await this.getAttributeHistoryUseCase.execute({
        attributeId: params.attributeId,
        actorId,
        meta: { method: req.method, route: '/results/graduate-attributes/:attributeId/history' },
      });
      // Se parsea antes de responder: un fallo de serialización no debe ocurrir tras confirmar.
      const body: AttributeHistoryResponseDto = attributeHistoryResponseSchema.parse(result);

      res.setHeader('Cache-Control', 'no-store').status(200).json(body);
    } catch (error) {
      next(error);
    }
  };
}
