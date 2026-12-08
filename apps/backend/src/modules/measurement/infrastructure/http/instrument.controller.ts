import type {
  CopyInstrumentRequestDto,
  CreateInstrumentRequestDto,
  InstrumentParamsDto,
  ListInstrumentsQueryDto,
  SaveInstrumentCriteriaRequestDto,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { CopyInstrumentUseCase } from '../../application/copy-instrument.js';
import type { CreateInstrumentUseCase } from '../../application/create-instrument.js';
import type { GetInstrumentUseCase } from '../../application/get-instrument.js';
import type { ListInstrumentsUseCase } from '../../application/list-instruments.js';
import type { SaveInstrumentCriteriaUseCase } from '../../application/save-instrument-criteria.js';

export interface InstrumentControllerDependencies {
  readonly createInstrumentUseCase: CreateInstrumentUseCase;
  readonly saveInstrumentCriteriaUseCase: SaveInstrumentCriteriaUseCase;
  readonly copyInstrumentUseCase: CopyInstrumentUseCase;
  readonly getInstrumentUseCase: GetInstrumentUseCase;
  readonly listInstrumentsUseCase: ListInstrumentsUseCase;
}

/** Controlador HTTP para `/instruments` (HU-055, RF-055). */
export class InstrumentController {
  private readonly createInstrumentUseCase: CreateInstrumentUseCase;
  private readonly saveInstrumentCriteriaUseCase: SaveInstrumentCriteriaUseCase;
  private readonly copyInstrumentUseCase: CopyInstrumentUseCase;
  private readonly getInstrumentUseCase: GetInstrumentUseCase;
  private readonly listInstrumentsUseCase: ListInstrumentsUseCase;

  constructor(deps: InstrumentControllerDependencies) {
    this.createInstrumentUseCase = deps.createInstrumentUseCase;
    this.saveInstrumentCriteriaUseCase = deps.saveInstrumentCriteriaUseCase;
    this.copyInstrumentUseCase = deps.copyInstrumentUseCase;
    this.getInstrumentUseCase = deps.getInstrumentUseCase;
    this.listInstrumentsUseCase = deps.listInstrumentsUseCase;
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
}
