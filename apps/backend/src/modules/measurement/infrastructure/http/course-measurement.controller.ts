import type {
  Annex11ParamsDto,
  CourseMeasurementDetailParamsDto,
  InitiateMeasurementParamsDto,
  InitiateMeasurementRequestDto,
  MeasurementTransitionParamsDto,
  PendingReviewMeasurementsQueryDto,
  ReturnMeasurementRequestDto,
  MarkNotEvaluatedRequestDto,
  RegisterScoresParamsDto,
  RegisterScoresRequestDto,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { ExportAnnex11PdfUseCase } from '../../application/export-annex-11-pdf.js';
import type { GenerateAnnex11UseCase } from '../../application/generate-annex-11.js';
import type { GetCourseMeasurementUseCase } from '../../application/get-course-measurement.js';
import type { InitiateMeasurementUseCase } from '../../application/initiate-measurement.js';
import type { ListMeasurementsPendingReviewUseCase } from '../../application/list-measurements-pending-review.js';
import type { MarkNotEvaluatedUseCase } from '../../application/mark-not-evaluated.js';
import type { RegisterScoresUseCase } from '../../application/register-scores.js';
import type { ReturnMeasurementUseCase } from '../../application/return-measurement.js';
import type { ReviewMeasurementUseCase } from '../../application/review-measurement.js';
import type { SubmitMeasurementUseCase } from '../../application/submit-measurement.js';

export interface CourseMeasurementControllerDependencies {
  readonly initiateMeasurementUseCase: InitiateMeasurementUseCase;
  readonly getCourseMeasurementUseCase: GetCourseMeasurementUseCase;
  readonly registerScoresUseCase: RegisterScoresUseCase;
  readonly markNotEvaluatedUseCase: MarkNotEvaluatedUseCase;
  readonly submitMeasurementUseCase: SubmitMeasurementUseCase;
  readonly returnMeasurementUseCase: ReturnMeasurementUseCase;
  readonly reviewMeasurementUseCase: ReviewMeasurementUseCase;
  readonly listMeasurementsPendingReviewUseCase: ListMeasurementsPendingReviewUseCase;
  readonly generateAnnex11UseCase: GenerateAnnex11UseCase;
  readonly exportAnnex11PdfUseCase: ExportAnnex11PdfUseCase;
}

/** Controlador HTTP para las rutas de medición por estudiante (HU-058, RF-058). */
export class CourseMeasurementController {
  private readonly initiateMeasurementUseCase: InitiateMeasurementUseCase;
  private readonly getCourseMeasurementUseCase: GetCourseMeasurementUseCase;
  readonly registerScoresUseCase: RegisterScoresUseCase;
  readonly markNotEvaluatedUseCase: MarkNotEvaluatedUseCase;
  private readonly submitMeasurementUseCase: SubmitMeasurementUseCase;
  private readonly returnMeasurementUseCase: ReturnMeasurementUseCase;
  private readonly reviewMeasurementUseCase: ReviewMeasurementUseCase;
  private readonly listMeasurementsPendingReviewUseCase: ListMeasurementsPendingReviewUseCase;
  private readonly generateAnnex11UseCase: GenerateAnnex11UseCase;
  private readonly exportAnnex11PdfUseCase: ExportAnnex11PdfUseCase;

  constructor(deps: CourseMeasurementControllerDependencies) {
    this.initiateMeasurementUseCase = deps.initiateMeasurementUseCase;
    this.getCourseMeasurementUseCase = deps.getCourseMeasurementUseCase;
    this.registerScoresUseCase = deps.registerScoresUseCase;
    this.markNotEvaluatedUseCase = deps.markNotEvaluatedUseCase;
    this.submitMeasurementUseCase = deps.submitMeasurementUseCase;
    this.returnMeasurementUseCase = deps.returnMeasurementUseCase;
    this.reviewMeasurementUseCase = deps.reviewMeasurementUseCase;
    this.listMeasurementsPendingReviewUseCase = deps.listMeasurementsPendingReviewUseCase;
    this.generateAnnex11UseCase = deps.generateAnnex11UseCase;
    this.exportAnnex11PdfUseCase = deps.exportAnnex11PdfUseCase;
  }

  initiateMeasurement: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params, body } = getValidated<
        InitiateMeasurementRequestDto,
        InitiateMeasurementParamsDto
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
      const { params } = getValidated<unknown, CourseMeasurementDetailParamsDto>(res);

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

  getAnnex11: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params } = getValidated<unknown, Annex11ParamsDto>(res);

      const result = await this.generateAnnex11UseCase.execute({
        measurementId: params.id,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  exportAnnex11Pdf: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params } = getValidated<unknown, Annex11ParamsDto>(res);

      const result = await this.exportAnnex11PdfUseCase.execute({
        measurementId: params.id,
        actorId,
        ip,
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

  registerScores: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params, body } = getValidated<RegisterScoresRequestDto, RegisterScoresParamsDto>(res);

      const result = await this.registerScoresUseCase.execute({
        measurementId: params.id,
        studentId: params.studentId,
        scores: body.scores,
        teacherComment: body.teacherComment,
        actorId,
        ip: req.ip ?? null,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  markNotEvaluated: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params, body } = getValidated<MarkNotEvaluatedRequestDto, RegisterScoresParamsDto>(
        res,
      );

      const result = await this.markNotEvaluatedUseCase.execute({
        measurementId: params.id,
        studentId: params.studentId,
        reason: body.reason,
        detail: body.detail,
        teacherComment: body.teacherComment,
        actorId,
        ip: req.ip ?? null,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  submitMeasurement: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params } = getValidated<unknown, MeasurementTransitionParamsDto>(res);

      const result = await this.submitMeasurementUseCase.execute({
        measurementId: params.id,
        actorId,
        ip: req.ip ?? null,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  returnMeasurement: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params, body } = getValidated<
        ReturnMeasurementRequestDto,
        MeasurementTransitionParamsDto
      >(res);

      const result = await this.returnMeasurementUseCase.execute({
        measurementId: params.id,
        observations: body.observations,
        actorId,
        ip: req.ip ?? null,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  reviewMeasurement: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params } = getValidated<unknown, MeasurementTransitionParamsDto>(res);

      const result = await this.reviewMeasurementUseCase.execute({
        measurementId: params.id,
        actorId,
        ip: req.ip ?? null,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  listPendingReview: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { query } = getValidated<unknown, unknown, PendingReviewMeasurementsQueryDto>(res);

      const result = await this.listMeasurementsPendingReviewUseCase.execute({
        actorId,
        page: query.page,
        pageSize: query.pageSize,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}
