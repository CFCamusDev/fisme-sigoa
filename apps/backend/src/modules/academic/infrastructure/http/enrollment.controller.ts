import type { EnrollmentImportQuery, EnrollmentOfferingParams } from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { ImportEnrollmentUseCase } from '../../application/import-enrollment.js';

export interface EnrollmentControllerDependencies {
  readonly importEnrollmentUseCase: ImportEnrollmentUseCase;
}

/** Controlador HTTP para estudiantes y matrícula por curso del semestre (HU-052, RF-052). */
export class EnrollmentController {
  private readonly importEnrollmentUseCase: ImportEnrollmentUseCase;

  constructor(deps: EnrollmentControllerDependencies) {
    this.importEnrollmentUseCase = deps.importEnrollmentUseCase;
  }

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
