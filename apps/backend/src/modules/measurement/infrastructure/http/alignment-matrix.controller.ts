import type { AlignmentStudyPlanParams } from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { GetAlignmentMatrixUseCase } from '../../application/get-alignment-matrix.js';

export interface AlignmentMatrixControllerDependencies {
  readonly getAlignmentMatrixUseCase: GetAlignmentMatrixUseCase;
}

/** Controlador HTTP para `/alignment-matrices` (HU-053, RF-053). */
export class AlignmentMatrixController {
  private readonly getAlignmentMatrixUseCase: GetAlignmentMatrixUseCase;

  constructor(deps: AlignmentMatrixControllerDependencies) {
    this.getAlignmentMatrixUseCase = deps.getAlignmentMatrixUseCase;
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
}
