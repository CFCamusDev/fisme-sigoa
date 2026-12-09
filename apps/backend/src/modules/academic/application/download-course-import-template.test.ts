import { COURSE_IMPORT_XLSX_MIME } from '@sigoa/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type {
  CourseImportTemplateBuilder,
  StudyPlanPermissionChecker,
} from '../domain/ports/index.js';
import { DownloadCourseImportTemplateUseCase } from './download-course-import-template.js';

describe('DownloadCourseImportTemplateUseCase', () => {
  let templateBuilder: MockProxy<CourseImportTemplateBuilder>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let useCase: DownloadCourseImportTemplateUseCase;

  beforeEach(() => {
    templateBuilder = mock<CourseImportTemplateBuilder>();
    permissionChecker = mock<StudyPlanPermissionChecker>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    templateBuilder.build.mockResolvedValue(Buffer.from('PK\x03\x04template'));

    useCase = new DownloadCourseImportTemplateUseCase({
      templateBuilder,
      permissionChecker,
    });
  });

  it('returns the template with the file name', async () => {
    const result = await useCase.execute({ actorId: 'actor-1' });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'academico.importar',
      scope: 'GLOBAL',
    });
    expect(result.fileName).toBe('plantilla-cursos.xlsx');
    expect(result.mimeType).toBe(COURSE_IMPORT_XLSX_MIME);
    expect(result.buffer.byteLength).toBeGreaterThan(0);
  });

  it('throws forbidden without academico.importar', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(useCase.execute({ actorId: 'actor-1' })).rejects.toThrow(ForbiddenError);
    expect(templateBuilder.build).not.toHaveBeenCalled();
  });
});
