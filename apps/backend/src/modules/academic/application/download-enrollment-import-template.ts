import { ENROLLMENT_IMPORT_XLSX_MIME } from '@sigoa/shared';
import type {
  EnrollmentImportTemplateBuilder,
  StudyPlanPermissionChecker,
} from '../domain/ports/index.js';

export interface DownloadEnrollmentImportTemplateDependencies {
  readonly templateBuilder: EnrollmentImportTemplateBuilder;
  readonly permissionChecker: StudyPlanPermissionChecker;
}

export interface DownloadEnrollmentImportTemplateResult {
  readonly buffer: Buffer;
  readonly fileName: string;
  readonly mimeType: string;
}

/**
 * Generates the downloadable Excel template for enrollment import (HU-052, INC-3, RS-074).
 */
export class DownloadEnrollmentImportTemplateUseCase {
  constructor(private readonly deps: DownloadEnrollmentImportTemplateDependencies) {}

  async execute(input: { actorId: string }): Promise<DownloadEnrollmentImportTemplateResult> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: input.actorId,
      permission: 'academico.importar',
      scope: 'GLOBAL',
    });

    const buffer = await this.deps.templateBuilder.build();

    return {
      buffer,
      fileName: 'plantilla-matricula.xlsx',
      mimeType: ENROLLMENT_IMPORT_XLSX_MIME,
    };
  }
}
