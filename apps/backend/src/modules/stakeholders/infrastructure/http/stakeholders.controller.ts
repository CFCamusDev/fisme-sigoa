import type { RequestHandler } from 'express';
import type {
  EditStakeholderRequest,
  ListStakeholdersQuery,
  RegisterStakeholderRequest,
  StakeholderHistoryParams,
  StakeholderIdParams,
  VoidStakeholderRequest,
} from '@sigoa/shared';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { EditStakeholderUseCase } from '../../application/edit-stakeholder.js';
import type { GetStakeholderHistoryUseCase } from '../../application/get-stakeholder-history.js';
import type { RegisterStakeholderUseCase } from '../../application/register-stakeholder.js';
import type { SearchStakeholdersUseCase } from '../../application/search-stakeholders.js';
import type { VoidStakeholderUseCase } from '../../application/void-stakeholder.js';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';

export interface StakeholdersControllerDependencies {
  readonly registerStakeholderUseCase: RegisterStakeholderUseCase;
  readonly editStakeholderUseCase: EditStakeholderUseCase;
  readonly voidStakeholderUseCase: VoidStakeholderUseCase;
  readonly searchStakeholdersUseCase: SearchStakeholdersUseCase;
  readonly getStakeholderHistoryUseCase: GetStakeholderHistoryUseCase;
}

/** Controlador de `/stakeholders` (HU-021). */
export class StakeholdersController {
  private readonly registerStakeholderUseCase: RegisterStakeholderUseCase;
  private readonly editStakeholderUseCase: EditStakeholderUseCase;
  private readonly voidStakeholderUseCase: VoidStakeholderUseCase;
  private readonly searchStakeholdersUseCase: SearchStakeholdersUseCase;
  private readonly getStakeholderHistoryUseCase: GetStakeholderHistoryUseCase;

  constructor(deps: StakeholdersControllerDependencies) {
    this.registerStakeholderUseCase = deps.registerStakeholderUseCase;
    this.editStakeholderUseCase = deps.editStakeholderUseCase;
    this.voidStakeholderUseCase = deps.voidStakeholderUseCase;
    this.searchStakeholdersUseCase = deps.searchStakeholdersUseCase;
    this.getStakeholderHistoryUseCase = deps.getStakeholderHistoryUseCase;
  }

  registerStakeholder: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const body = req.body as RegisterStakeholderRequest;

      const response = await this.registerStakeholderUseCase.execute({
        ...body,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(201).json(response);
    } catch (error) {
      next(error);
    }
  };

  editStakeholder: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { id } = req.params as StakeholderIdParams;
      const body = req.body as EditStakeholderRequest;

      const response = await this.editStakeholderUseCase.execute({
        ...body,
        id,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  voidStakeholder: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { id } = req.params as StakeholderIdParams;
      const body = req.body as VoidStakeholderRequest;

      const response = await this.voidStakeholderUseCase.execute({
        id,
        reason: body.reason,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  listStakeholders: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const query = getValidated<unknown, unknown, ListStakeholdersQuery>(res).query;

      const response = await this.searchStakeholdersUseCase.execute({
        actorId,
        search: query.search,
        kind: query.kind,
        status: query.status,
        document: query.document,
        page: query.page,
        pageSize: query.pageSize,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  getStakeholderHistory: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { id } = req.params as StakeholderHistoryParams;

      const response = await this.getStakeholderHistoryUseCase.execute({
        actorId,
        stakeholderId: id,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };
}
