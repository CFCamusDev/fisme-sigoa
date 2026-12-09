import type {
  ChangeEnrollmentStatusRequest,
  EnrollmentImportQuery,
  EnrollmentListQuery,
  EnrollmentOfferingParams,
  EnrollmentParams,
  RegisterEnrollmentRequest,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { ChangeEnrollmentStatusUseCase } from '../../application/change-enrollment-status.js';
import type { DownloadEnrollmentImportTemplateUseCase } from '../../application/download-enrollment-import-template.js';
import type { ImportEnrollmentUseCase } from '../../application/import-enrollment.js';
import type { ListEnrollmentsUseCase } from '../../application/list-enrollments.js';
import type { RegisterEnrollmentUseCase } from '../../application/register-enrollment.js';

export interface EnrollmentControllerDependencies {
  readonly listEnrollmentsUseCase: ListEnrollmentsUseCase;
  readonly registerEnrollmentUseCase: RegisterEnrollmentUseCase;
  readonly importEnrollmentUseCase: ImportEnrollmentUseCase;
  readonly downloadImportTemplateUseCase: DownloadEnrollmentImportTemplateUseCase;
  readonly changeEnrollmentStatusUseCase: ChangeEnrollmentStatusUseCase;
}

/** Controlador HTTP para estudiantes y matrícula por curso del semestre (HU-052, RF-052). */
export class EnrollmentController {
  private readonly listEnrollmentsUseCase: ListEnrollmentsUseCase;
  private readonly registerEnrollmentUseCase: RegisterEnrollmentUseCase;
  private readonly importEnrollmentUseCase: ImportEnrollmentUseCase;
  private readonly downloadImportTemplateUseCase: DownloadEnrollmentImportTemplateUseCase;
  private readonly changeEnrollmentStatusUseCase: ChangeEnrollmentStatusUseCase;

  constructor(deps: EnrollmentControllerDependencies) {
    this.listEnrollmentsUseCase = deps.listEnrollmentsUseCase;
    this.registerEnrollmentUseCase = deps.registerEnrollmentUseCase;
    this.importEnrollmentUseCase = deps.importEnrollmentUseCase;
    this.downloadImportTemplateUseCase = deps.downloadImportTemplateUseCase;
    this.changeEnrollmentStatusUseCase = deps.changeEnrollmentStatusUseCase;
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

  downloadImportTemplate: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);

      const result = await this.downloadImportTemplateUseCase.execute({ actorId });

      res
        .setHeader('Cache-Control', 'no-store')
        .setHeader('Content-Type', result.mimeType)
        .setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`)
        .status(200)
        .send(result.buffer);
    } catch (error) {
      next(error);
    }
  };

  changeEnrollmentStatus: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<ChangeEnrollmentStatusRequest, EnrollmentParams>(res);

      const response = await this.changeEnrollmentStatusUseCase.execute({
        enrollmentId: params.id,
        status: body.status,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };
}
