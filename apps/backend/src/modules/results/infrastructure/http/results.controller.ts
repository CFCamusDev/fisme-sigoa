import {
  attributeResultsResponseSchema,
  type AttributeResultsQueryDto,
  type AttributeResultsResponseDto,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { CalculateAttributeResultsUseCase } from '../../application/calculate-attribute-results.js';

export interface ResultsControllerDependencies {
  readonly calculateAttributeResultsUseCase: CalculateAttributeResultsUseCase;
}

/** Se parsea antes de responder: un fallo de serialización no debe ocurrir tras confirmar. */
function toResponse(result: unknown): AttributeResultsResponseDto {
  return attributeResultsResponseSchema.parse(result);
}

export class ResultsController {
  private readonly calculateAttributeResultsUseCase: CalculateAttributeResultsUseCase;

  constructor(deps: ResultsControllerDependencies) {
    this.calculateAttributeResultsUseCase = deps.calculateAttributeResultsUseCase;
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
}
