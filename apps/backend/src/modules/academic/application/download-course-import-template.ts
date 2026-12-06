import { COURSE_IMPORT_XLSX_MIME } from '@sigoa/shared';
import type {
  CourseImportTemplateBuilder,
  StudyPlanPermissionChecker,
} from '../domain/ports/index.js';

export interface DownloadCourseImportTemplateDependencies {
  readonly templateBuilder: CourseImportTemplateBuilder;
  readonly permissionChecker: StudyPlanPermissionChecker;
}

export interface DownloadCourseImportTemplateResult {
  readonly buffer: Buffer;
  readonly fileName: string;
  readonly mimeType: string;
}

/**
 * Genera la plantilla Excel descargable para importación de cursos (HU-050, INC-2, RS-074).
 */
export class DownloadCourseImportTemplateUseCase {
  constructor(private readonly deps: DownloadCourseImportTemplateDependencies) {}

  async execute(input: { actorId: string }): Promise<DownloadCourseImportTemplateResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: input.actorId,
      permission: 'academico.importar',
      scope: 'GLOBAL',
    });

    const buffer = await this.deps.templateBuilder.build();

    return {
      buffer,
      fileName: 'plantilla-cursos.xlsx',
      mimeType: COURSE_IMPORT_XLSX_MIME,
    };
  }
}
