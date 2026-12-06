import type {
  CourseImportQuery,
  CourseListQuery,
  CourseStudyPlanParams,
  RegisterCourseRequest,
} from '@sigoa/shared';
import type { RequestHandler } from 'express';
import { resolveRequestActor } from '../../../../shared/middleware/resolve-request-actor.js';
import { getValidated } from '../../../../shared/middleware/validate-request.js';
import type { DownloadCourseImportTemplateUseCase } from '../../application/download-course-import-template.js';
import type { ImportCoursesUseCase } from '../../application/import-courses.js';
import type { ListCoursesUseCase } from '../../application/list-courses.js';
import type { RegisterCourseUseCase } from '../../application/register-course.js';

export interface CourseControllerDependencies {
  readonly registerCourseUseCase: RegisterCourseUseCase;
  readonly listCoursesUseCase: ListCoursesUseCase;
  readonly importCoursesUseCase: ImportCoursesUseCase;
  readonly downloadCourseImportTemplateUseCase: DownloadCourseImportTemplateUseCase;
}

/** Controlador HTTP para cursos de un plan de estudios (HU-050, RF-050). */
export class CourseController {
  private readonly registerCourseUseCase: RegisterCourseUseCase;
  private readonly listCoursesUseCase: ListCoursesUseCase;
  private readonly importCoursesUseCase: ImportCoursesUseCase;
  private readonly downloadCourseImportTemplateUseCase: DownloadCourseImportTemplateUseCase;

  constructor(deps: CourseControllerDependencies) {
    this.registerCourseUseCase = deps.registerCourseUseCase;
    this.listCoursesUseCase = deps.listCoursesUseCase;
    this.importCoursesUseCase = deps.importCoursesUseCase;
    this.downloadCourseImportTemplateUseCase = deps.downloadCourseImportTemplateUseCase;
  }

  listCourses: RequestHandler = async (req, res, next) => {
    try {
      const { actorId } = resolveRequestActor(req);
      const { params, query } = getValidated<unknown, CourseStudyPlanParams, CourseListQuery>(res);

      const response = await this.listCoursesUseCase.execute({
        studyPlanId: params.id,
        page: query.page,
        pageSize: query.pageSize,
        actorId,
      });

      res.setHeader('Cache-Control', 'no-store').status(200).json(response);
    } catch (error) {
      next(error);
    }
  };

  registerCourse: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, body } = getValidated<RegisterCourseRequest, CourseStudyPlanParams>(res);

      const response = await this.registerCourseUseCase.execute({
        studyPlanId: params.id,
        ...body,
        actorId,
        ip,
      });

      res.setHeader('Cache-Control', 'no-store').status(201).json(response);
    } catch (error) {
      next(error);
    }
  };

  importCourses: RequestHandler = async (req, res, next) => {
    try {
      const { actorId, ip } = resolveRequestActor(req);
      const { params, query } = getValidated<unknown, CourseStudyPlanParams, CourseImportQuery>(
        res,
      );

      const response = await this.importCoursesUseCase.execute({
        studyPlanId: params.id,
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

      const result = await this.downloadCourseImportTemplateUseCase.execute({ actorId });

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
}
