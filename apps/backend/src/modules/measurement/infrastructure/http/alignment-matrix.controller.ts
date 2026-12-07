import type {
  AlignmentMatrixParams,
  AlignmentStudyPlanParams,
  MarkAlignmentCellsRequest,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { GetAlignmentMatrixUseCase } from '../../application/get-alignment-matrix.js';
import type { MarkAlignmentCellsUseCase } from '../../application/mark-alignment-cells.js';

export interface AlignmentMatrixControllerDependencies {
  readonly getAlignmentMatrixUseCase: GetAlignmentMatrixUseCase;
  readonly markAlignmentCellsUseCase: MarkAlignmentCellsUseCase;
}

/** Controlador HTTP para `/alignment-matrices` (HU-053, RF-053). */
export class AlignmentMatrixController {
  private readonly getAlignmentMatrixUseCase: GetAlignmentMatrixUseCase;
  private readonly markAlignmentCellsUseCase: MarkAlignmentCellsUseCase;

  constructor(deps: AlignmentMatrixControllerDependencies) {
    this.getAlignmentMatrixUseCase = deps.getAlignmentMatrixUseCase;
    this.markAlignmentCellsUseCase = deps.markAlignmentCellsUseCase;
  }

  getAlignmentMatrix: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params } = getValidated<unknown, AlignmentStudyPlanParams>(res);

      const response = await this.getAlignmentMatrixUseCase.execute({
        studyPlanId: params.studyPlanId,
        actorId,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  markAlignmentCells: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<MarkAlignmentCellsRequest, AlignmentMatrixParams>(res);

      const response = await this.markAlignmentCellsUseCase.execute({
        matrixId: params.id,
        changes: body.changes,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };
}
