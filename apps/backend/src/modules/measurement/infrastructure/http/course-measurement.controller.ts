import type {
  CourseMeasurementDetailParamsDto,
  InitiateMeasurementParamsDto,
  InitiateMeasurementRequestDto,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { GetCourseMeasurementUseCase } from '../../application/get-course-measurement.js';
import type { InitiateMeasurementUseCase } from '../../application/initiate-measurement.js';
import type { MarkNotEvaluatedUseCase } from '../../application/mark-not-evaluated.js';
import type { RegisterScoresUseCase } from '../../application/register-scores.js';

export interface CourseMeasurementControllerDependencies {
  readonly initiateMeasurementUseCase: InitiateMeasurementUseCase;
  readonly getCourseMeasurementUseCase: GetCourseMeasurementUseCase;
  readonly registerScoresUseCase: RegisterScoresUseCase;
  readonly markNotEvaluatedUseCase: MarkNotEvaluatedUseCase;
}

/** Controlador HTTP para las rutas de medición por estudiante (HU-058, RF-058). */
export class CourseMeasurementController {
  private readonly initiateMeasurementUseCase: InitiateMeasurementUseCase;
  private readonly getCourseMeasurementUseCase: GetCourseMeasurementUseCase;
  readonly registerScoresUseCase: RegisterScoresUseCase;
  readonly markNotEvaluatedUseCase: MarkNotEvaluatedUseCase;

  constructor(deps: CourseMeasurementControllerDependencies) {
    this.initiateMeasurementUseCase = deps.initiateMeasurementUseCase;
    this.getCourseMeasurementUseCase = deps.getCourseMeasurementUseCase;
    this.registerScoresUseCase = deps.registerScoresUseCase;
    this.markNotEvaluatedUseCase = deps.markNotEvaluatedUseCase;
  }

  initiateMeasurement: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params, body } = getValidated<
        InitiateMeasurementParamsDto,
        InitiateMeasurementRequestDto
      >(res);

      const result = await this.initiateMeasurementUseCase.execute({
        courseOfferingId: params.id,
        instrumentId: body.instrumentId,
        actorId,
        ip: req.ip ?? null,
      });

      res
        .setHeader('Cache-Control', 'no-store')
        .status(result.created ? 201 : 200)
        .json(result);
    } catch (error) {
      next(error);
    }
  };

  getCourseMeasurement: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params } = getValidated<CourseMeasurementDetailParamsDto>(res);

      const result = await this.getCourseMeasurementUseCase.execute({
        courseOfferingId: params.id,
        instrumentId: params.instrumentId,
        actorId,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}
