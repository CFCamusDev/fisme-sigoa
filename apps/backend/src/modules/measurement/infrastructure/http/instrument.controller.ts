import type {
  ApproveInstrumentRequestDto,
  CopyInstrumentRequestDto,
  CreateInstrumentRequestDto,
  DefineIndicatorsRequestDto,
  InstrumentParamsDto,
  ListInstrumentsQueryDto,
  ObserveInstrumentRequestDto,
  PendingInstrumentsQueryDto,
  SaveInstrumentCriteriaRequestDto,
  SubmitInstrumentRequestDto,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { ApproveInstrumentUseCase } from '../../application/approve-instrument.js';
import type { CopyInstrumentUseCase } from '../../application/copy-instrument.js';
import type { CreateInstrumentUseCase } from '../../application/create-instrument.js';
import type { DefineIndicatorsUseCase } from '../../application/define-indicators.js';
import type { GetIndicatorMappingUseCase } from '../../application/get-indicator-mapping.js';
import type { GetInstrumentUseCase } from '../../application/get-instrument.js';
import type { ListInstrumentsUseCase } from '../../application/list-instruments.js';
import type { ListPendingInstrumentsUseCase } from '../../application/list-pending-instruments.js';
import type { ObserveInstrumentUseCase } from '../../application/observe-instrument.js';
import type { SaveInstrumentCriteriaUseCase } from '../../application/save-instrument-criteria.js';
import type { SubmitInstrumentUseCase } from '../../application/submit-instrument.js';

export interface InstrumentControllerDependencies {
  readonly createInstrumentUseCase: CreateInstrumentUseCase;
  readonly saveInstrumentCriteriaUseCase: SaveInstrumentCriteriaUseCase;
  readonly defineIndicatorsUseCase: DefineIndicatorsUseCase;
  readonly getIndicatorMappingUseCase: GetIndicatorMappingUseCase;
  readonly copyInstrumentUseCase: CopyInstrumentUseCase;
  readonly getInstrumentUseCase: GetInstrumentUseCase;
  readonly listInstrumentsUseCase: ListInstrumentsUseCase;
  readonly listPendingInstrumentsUseCase: ListPendingInstrumentsUseCase;
  readonly submitInstrumentUseCase: SubmitInstrumentUseCase;
  readonly observeInstrumentUseCase: ObserveInstrumentUseCase;
  readonly approveInstrumentUseCase: ApproveInstrumentUseCase;
}

/** Controlador HTTP para `/instruments` (HU-055, RF-055; HU-056, RF-056; HU-057, RF-057). */
export class InstrumentController {
  private readonly createInstrumentUseCase: CreateInstrumentUseCase;
  private readonly saveInstrumentCriteriaUseCase: SaveInstrumentCriteriaUseCase;
  private readonly defineIndicatorsUseCase: DefineIndicatorsUseCase;
  private readonly getIndicatorMappingUseCase: GetIndicatorMappingUseCase;
  private readonly copyInstrumentUseCase: CopyInstrumentUseCase;
  private readonly getInstrumentUseCase: GetInstrumentUseCase;
  private readonly listInstrumentsUseCase: ListInstrumentsUseCase;
  private readonly listPendingInstrumentsUseCase: ListPendingInstrumentsUseCase;
  private readonly submitInstrumentUseCase: SubmitInstrumentUseCase;
  private readonly observeInstrumentUseCase: ObserveInstrumentUseCase;
  private readonly approveInstrumentUseCase: ApproveInstrumentUseCase;

  constructor(deps: InstrumentControllerDependencies) {
    this.createInstrumentUseCase = deps.createInstrumentUseCase;
    this.saveInstrumentCriteriaUseCase = deps.saveInstrumentCriteriaUseCase;
    this.defineIndicatorsUseCase = deps.defineIndicatorsUseCase;
    this.getIndicatorMappingUseCase = deps.getIndicatorMappingUseCase;
    this.copyInstrumentUseCase = deps.copyInstrumentUseCase;
    this.getInstrumentUseCase = deps.getInstrumentUseCase;
    this.listInstrumentsUseCase = deps.listInstrumentsUseCase;
    this.listPendingInstrumentsUseCase = deps.listPendingInstrumentsUseCase;
    this.submitInstrumentUseCase = deps.submitInstrumentUseCase;
    this.observeInstrumentUseCase = deps.observeInstrumentUseCase;
    this.approveInstrumentUseCase = deps.approveInstrumentUseCase;
  }

  listInstruments: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { query } = getValidated<unknown, unknown, ListInstrumentsQueryDto>(res);

      const response = await this.listInstrumentsUseCase.execute({
        actorId,
        courseOfferingId: query.courseOfferingId,
        examples: query.examples,
        page: query.page,
        pageSize: query.pageSize,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  listPendingInstruments: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { query } = getValidated<unknown, unknown, PendingInstrumentsQueryDto>(res);

      const response = await this.listPendingInstrumentsUseCase.execute({
        actorId,
        page: query.page,
        pageSize: query.pageSize,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  getInstrument: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params } = getValidated<unknown, InstrumentParamsDto>(res);

      const response = await this.getInstrumentUseCase.execute({
        actorId,
        instrumentId: params.id,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  createInstrument: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { body } = getValidated<CreateInstrumentRequestDto>(res);

      const response = await this.createInstrumentUseCase.execute({
        actorId,
        courseOfferingId: body.courseOfferingId,
        type: body.type,
        title: body.title,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(201).json(response);
    } catch (error) {
      next(error);
    }
  };

  saveInstrumentCriteria: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<SaveInstrumentCriteriaRequestDto, InstrumentParamsDto>(
        res,
      );

      const response = await this.saveInstrumentCriteriaUseCase.execute({
        actorId,
        instrumentId: params.id,
        criteria: body.criteria,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  defineIndicators: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<DefineIndicatorsRequestDto, InstrumentParamsDto>(res);

      const response = await this.defineIndicatorsUseCase.execute({
        actorId,
        instrumentId: params.id,
        input: body,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  getIndicatorMapping: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params } = getValidated<unknown, InstrumentParamsDto>(res);

      const response = await this.getIndicatorMappingUseCase.execute({
        actorId,
        instrumentId: params.id,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  copyInstrument: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<CopyInstrumentRequestDto, InstrumentParamsDto>(res);

      const response = await this.copyInstrumentUseCase.execute({
        actorId,
        sourceInstrumentId: params.id,
        courseOfferingId: body.courseOfferingId,
        title: body.title,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(201).json(response);
    } catch (error) {
      next(error);
    }
  };

  submitInstrument: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params } = getValidated<SubmitInstrumentRequestDto, InstrumentParamsDto>(res);

      const response = await this.submitInstrumentUseCase.execute({
        actorId,
        instrumentId: params.id,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  observeInstrument: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params, body } = getValidated<ObserveInstrumentRequestDto, InstrumentParamsDto>(res);

      const response = await this.observeInstrumentUseCase.execute({
        actorId,
        instrumentId: params.id,
        comment: body.comment,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  approveInstrument: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params } = getValidated<ApproveInstrumentRequestDto, InstrumentParamsDto>(res);

      const response = await this.approveInstrumentUseCase.execute({
        actorId,
        instrumentId: params.id,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };
}
