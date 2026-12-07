import type {
  EnrollmentImportQuery,
  EnrollmentListQuery,
  EnrollmentOfferingParams,
  RegisterEnrollmentRequest,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { ImportEnrollmentUseCase } from '../../application/import-enrollment.js';
import type { ListEnrollmentsUseCase } from '../../application/list-enrollments.js';
import type { RegisterEnrollmentUseCase } from '../../application/register-enrollment.js';

export interface EnrollmentControllerDependencies {
  readonly listEnrollmentsUseCase: ListEnrollmentsUseCase;
  readonly registerEnrollmentUseCase: RegisterEnrollmentUseCase;
  readonly importEnrollmentUseCase: ImportEnrollmentUseCase;
}

/** Controlador HTTP para estudiantes y matrícula por curso del semestre (HU-052, RF-052). */
export class EnrollmentController {
  private readonly listEnrollmentsUseCase: ListEnrollmentsUseCase;
  private readonly registerEnrollmentUseCase: RegisterEnrollmentUseCase;
  private readonly importEnrollmentUseCase: ImportEnrollmentUseCase;

  constructor(deps: EnrollmentControllerDependencies) {
    this.listEnrollmentsUseCase = deps.listEnrollmentsUseCase;
    this.registerEnrollmentUseCase = deps.registerEnrollmentUseCase;
    this.importEnrollmentUseCase = deps.importEnrollmentUseCase;
  }

  listEnrollments: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params, query } = getValidated<
        unknown,
        EnrollmentOfferingParams,
        EnrollmentListQuery
      >(res);

      const response = await this.listEnrollmentsUseCase.execute({
        courseOfferingId: params.id,
        page: query.page,
        pageSize: query.pageSize,
        actorId,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  registerEnrollment: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<RegisterEnrollmentRequest, EnrollmentOfferingParams>(
        res,
      );

      const response = await this.registerEnrollmentUseCase.execute({
        courseOfferingId: params.id,
        ...body,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(201).json(response);
    } catch (error) {
      next(error);
    }
  };

  importEnrollments: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, query } = getValidated<
        unknown,
        EnrollmentOfferingParams,
        EnrollmentImportQuery
      >(res);

      const response = await this.importEnrollmentUseCase.execute({
        courseOfferingId: params.id,
        mode: query.mode,
        buffer: req.body as Buffer,
        actorId,
        ip,
      });

      const statusCode = query.mode === 'confirm' ? 201 : 200;
      res.setHeader('Cache-Control', 'no-store').status(statusCode).json(response);
    } catch (error) {
      next(error);
    }
  };
}
