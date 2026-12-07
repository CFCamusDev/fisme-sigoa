import type {
  AlignmentMatrixParams,
  AlignmentStudyPlanParams,
  MarkAlignmentCellsRequest,
  OpenAlignmentMatrixRequest,
  UpdateAlignmentMarkScaleRequest,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { GetAlignmentMatrixUseCase } from '../../application/get-alignment-matrix.js';
import type { ExportAlignmentMatrixPdfUseCase } from '../../application/export-alignment-matrix-pdf.js';
import type { MarkAlignmentCellsUseCase } from '../../application/mark-alignment-cells.js';
import type { OpenAlignmentMatrixUseCase } from '../../application/open-alignment-matrix.js';
import type { UpdateAlignmentMarkScaleUseCase } from '../../application/update-alignment-mark-scale.js';

export interface AlignmentMatrixControllerDependencies {
  readonly getAlignmentMatrixUseCase: GetAlignmentMatrixUseCase;
  readonly markAlignmentCellsUseCase: MarkAlignmentCellsUseCase;
  readonly openAlignmentMatrixUseCase: OpenAlignmentMatrixUseCase;
  readonly updateAlignmentMarkScaleUseCase: UpdateAlignmentMarkScaleUseCase;
  readonly exportAlignmentMatrixPdfUseCase: ExportAlignmentMatrixPdfUseCase;
}

/** Controlador HTTP para `/alignment-matrices` (HU-053, RF-053). */
export class AlignmentMatrixController {
  private readonly getAlignmentMatrixUseCase: GetAlignmentMatrixUseCase;
  private readonly markAlignmentCellsUseCase: MarkAlignmentCellsUseCase;
  private readonly openAlignmentMatrixUseCase: OpenAlignmentMatrixUseCase;
  private readonly updateAlignmentMarkScaleUseCase: UpdateAlignmentMarkScaleUseCase;
  private readonly exportAlignmentMatrixPdfUseCase: ExportAlignmentMatrixPdfUseCase;

  constructor(deps: AlignmentMatrixControllerDependencies) {
    this.getAlignmentMatrixUseCase = deps.getAlignmentMatrixUseCase;
    this.markAlignmentCellsUseCase = deps.markAlignmentCellsUseCase;
    this.openAlignmentMatrixUseCase = deps.openAlignmentMatrixUseCase;
    this.updateAlignmentMarkScaleUseCase = deps.updateAlignmentMarkScaleUseCase;
    this.exportAlignmentMatrixPdfUseCase = deps.exportAlignmentMatrixPdfUseCase;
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

  openAlignmentMatrix: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { body } = getValidated<OpenAlignmentMatrixRequest>(res);

      const response = await this.openAlignmentMatrixUseCase.execute({
        studyPlanId: body.studyPlanId,
        markScale: body.markScale,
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

  updateAlignmentMarkScale: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<UpdateAlignmentMarkScaleRequest, AlignmentMatrixParams>(
        res,
      );

      const response = await this.updateAlignmentMarkScaleUseCase.execute({
        matrixId: params.id,
        markScale: body.markScale,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  exportAlignmentMatrixPdf: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params } = getValidated<unknown, AlignmentMatrixParams>(res);

      const result = await this.exportAlignmentMatrixPdfUseCase.execute({
        matrixId: params.id,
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
}
