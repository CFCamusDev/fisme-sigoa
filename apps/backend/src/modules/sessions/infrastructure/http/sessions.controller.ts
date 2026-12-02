import type {
  ConvokeSessionRequest,
  CreateSessionRequest,
  ListSessionsByExecutionQuery,
  ProcessExecutionIdParam,
  RegisterSessionAttendeesRequest,
  RetryConvocationRequest,
  SessionIdParam,
  UpdateSessionRequest,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { ConvokeSessionUseCase } from '../../application/convoke-session.js';
import type { EditSessionUseCase } from '../../application/edit-session.js';
import type { GetSessionConvocationsUseCase } from '../../application/get-session-convocations.js';
import type { ListSessionAttendeesUseCase } from '../../application/list-session-attendees.js';
import type { ListSessionsByExecutionUseCase } from '../../application/list-sessions-by-execution.js';
import type { RegisterAttendeesUseCase } from '../../application/register-attendees.js';
import type { RegisterSessionUseCase } from '../../application/register-session.js';
import type { RetryConvocationUseCase } from '../../application/retry-convocation.js';

export interface SessionsControllerDependencies {
  readonly getSessionConvocationsUseCase: GetSessionConvocationsUseCase;
  readonly convokeSessionUseCase: ConvokeSessionUseCase;
  readonly retryConvocationUseCase: RetryConvocationUseCase;
  readonly registerSessionUseCase: RegisterSessionUseCase;
  readonly editSessionUseCase: EditSessionUseCase;
  readonly listSessionsByExecutionUseCase: ListSessionsByExecutionUseCase;
  readonly registerAttendeesUseCase: RegisterAttendeesUseCase;
  readonly listSessionAttendeesUseCase: ListSessionAttendeesUseCase;
}

/** HTTP controller for `/sessions` and `/process-executions/:id/sessions` (HU-032, HU-033). */
export class SessionsController {
  private readonly getSessionConvocationsUseCase: GetSessionConvocationsUseCase;
  private readonly convokeSessionUseCase: ConvokeSessionUseCase;
  private readonly retryConvocationUseCase: RetryConvocationUseCase;
  private readonly registerSessionUseCase: RegisterSessionUseCase;
  private readonly editSessionUseCase: EditSessionUseCase;
  private readonly listSessionsByExecutionUseCase: ListSessionsByExecutionUseCase;
  private readonly registerAttendeesUseCase: RegisterAttendeesUseCase;
  private readonly listSessionAttendeesUseCase: ListSessionAttendeesUseCase;

  constructor(deps: SessionsControllerDependencies) {
    this.getSessionConvocationsUseCase = deps.getSessionConvocationsUseCase;
    this.convokeSessionUseCase = deps.convokeSessionUseCase;
    this.retryConvocationUseCase = deps.retryConvocationUseCase;
    this.registerSessionUseCase = deps.registerSessionUseCase;
    this.editSessionUseCase = deps.editSessionUseCase;
    this.listSessionsByExecutionUseCase = deps.listSessionsByExecutionUseCase;
    this.registerAttendeesUseCase = deps.registerAttendeesUseCase;
    this.listSessionAttendeesUseCase = deps.listSessionAttendeesUseCase;
  }

  getSessionConvocations: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params } = getValidated<unknown, SessionIdParam>(res);

      const response = await this.getSessionConvocationsUseCase.execute({
        sessionId: params.id,
        actorId,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  convokeSession: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<ConvokeSessionRequest, SessionIdParam>(res);

      const response = await this.convokeSessionUseCase.execute({
        sessionId: params.id,
        kind: body.kind,
        message: body.message ?? null,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(201).json(response);
    } catch (error) {
      next(error);
    }
  };

  retryConvocation: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params } = getValidated<RetryConvocationRequest, SessionIdParam>(res);

      const response = await this.retryConvocationUseCase.execute({
        sessionId: params.id,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  registerSession: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const body = req.body as CreateSessionRequest;

      const response = await this.registerSessionUseCase.execute({
        ...body,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(201).json(response);
    } catch (error) {
      next(error);
    }
  };

  editSession: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<UpdateSessionRequest, SessionIdParam>(res);

      const response = await this.editSessionUseCase.execute({
        ...body,
        sessionId: params.id,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  listSessionsByExecution: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params, query } = getValidated<
        unknown,
        ProcessExecutionIdParam,
        ListSessionsByExecutionQuery
      >(res);

      const response = await this.listSessionsByExecutionUseCase.execute({
        actorId,
        executionId: params.id,
        page: query.page,
        pageSize: query.pageSize,
      });

      res.status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  registerAttendees: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<RegisterSessionAttendeesRequest, SessionIdParam>(res);

      const response = await this.registerAttendeesUseCase.execute({
        sessionId: params.id,
        attendees: body.attendees,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  listAttendees: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params } = getValidated<unknown, SessionIdParam>(res);

      const response = await this.listSessionAttendeesUseCase.execute({
        sessionId: params.id,
        actorId,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };
}
