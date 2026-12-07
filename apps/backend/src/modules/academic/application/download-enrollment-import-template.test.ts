import { ENROLLMENT_IMPORT_XLSX_MIME } from '@sigoa/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type {
  EnrollmentImportTemplateBuilder,
  StudyPlanPermissionChecker,
} from '../domain/ports/index.js';
import { DownloadEnrollmentImportTemplateUseCase } from './download-enrollment-import-template.js';

describe('DownloadEnrollmentImportTemplateUseCase', () => {
  let templateBuilder: MockProxy<EnrollmentImportTemplateBuilder>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let useCase: DownloadEnrollmentImportTemplateUseCase;

  beforeEach(() => {
    templateBuilder = mock<EnrollmentImportTemplateBuilder>();
    permissionChecker = mock<StudyPlanPermissionChecker>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    templateBuilder.build.mockResolvedValue(Buffer.from('PK\x03\x04template'));

    useCase = new DownloadEnrollmentImportTemplateUseCase({
      templateBuilder,
      permissionChecker,
    });
  });

  it('rejects callers without academico.importar permission', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(useCase.execute({ actorId: 'actor-1' })).rejects.toThrow(ForbiddenError);

    expect(templateBuilder.build).not.toHaveBeenCalled();
  });

  it('returns the xlsx buffer with fileName plantilla-matricula.xlsx', async () => {
    const result = await useCase.execute({ actorId: 'actor-1' });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'academico.importar',
      scope: 'GLOBAL',
    });
    expect(result.fileName).toBe('plantilla-matricula.xlsx');
    expect(result.mimeType).toBe(ENROLLMENT_IMPORT_XLSX_MIME);
    expect(result.buffer.subarray(0, 4)).toEqual(Buffer.from('PK\x03\x04'));
  });
});
