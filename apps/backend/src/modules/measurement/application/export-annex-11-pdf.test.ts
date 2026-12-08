import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { CourseMeasurement } from '../domain/entities/course-measurement.js';
import { CourseMeasurementNotFoundError } from '../domain/errors/measurement-errors.js';
import type { Annex11PdfGenerator } from '../domain/ports/annex-11-pdf-generator.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import { ExportAnnex11PdfUseCase } from './export-annex-11-pdf.js';
import type { GenerateAnnex11UseCase } from './generate-annex-11.js';

const NOW = new Date('2026-12-08T10:00:00Z');

describe('ExportAnnex11PdfUseCase (HU-060, INC-2)', () => {
  let permissionChecker: MockProxy<MeasurementPermissionChecker>;
  let repository: MockProxy<CourseMeasurementRepository>;
  let generate: MockProxy<Pick<GenerateAnnex11UseCase, 'execute'>>;
  let pdfGenerator: MockProxy<Annex11PdfGenerator>;
  let useCase: ExportAnnex11PdfUseCase;

  beforeEach(() => {
    permissionChecker = mock<MeasurementPermissionChecker>();
    repository = mock<CourseMeasurementRepository>();
    generate = mock<Pick<GenerateAnnex11UseCase, 'execute'>>();
    pdfGenerator = mock<Annex11PdfGenerator>();

    repository.findById.mockResolvedValue({
      id: 'meas-1',
      courseOfferingId: 'offering-1',
      instrumentId: 'inst-1',
      status: 'REVIEWED',
      observations: null,
      parametersUsed: { UMBRAL_LOGRADO: 14 },
      submittedAt: NOW,
      reviewedAt: NOW,
      createdBy: 'teacher-1',
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
    } satisfies CourseMeasurement);
    permissionChecker.assertAllowedOnResource.mockResolvedValue();
    generate.execute.mockResolvedValue({
      measurement: { id: 'meas-1', status: 'REVIEWED' },
      general: {
        attributeName: null,
        courseName: 'Programación',
        cycleAndCurriculum: 'Ciclo 3 · Currículo 2',
        evidence: 'Rúbrica',
        teacherName: null,
        semesterCode: '2026-I',
      },
      threshold: 14,
      goal: 70,
      indicators: [],
      indirect: null,
      students: [],
    });
    pdfGenerator.generate.mockResolvedValue({ pdf: Buffer.from('%PDF'), fileName: 'anexo.pdf' });

    useCase = new ExportAnnex11PdfUseCase({
      permissionChecker,
      courseMeasurementRepository: repository,
      generateAnnex11: generate,
      pdfGenerator,
    });
  });

  it('checks the download permission on the course and exports the pdf', async () => {
    const result = await useCase.execute({
      measurementId: 'meas-1',
      actorId: 'teacher-1',
      ip: '10.0.0.1',
    });

    expect(result).toEqual({ pdf: Buffer.from('%PDF'), fileName: 'anexo.pdf' });
    expect(permissionChecker.assertAllowedOnResource).toHaveBeenCalledWith({
      actorId: 'teacher-1',
      permission: 'documento.descargar',
      resource: { type: 'COURSE_OFFERING', id: 'offering-1' },
    });
    expect(pdfGenerator.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'teacher-1',
        ip: '10.0.0.1',
        fileLabel: 'anexo-11-2026-I',
        subject: expect.objectContaining({ entity: 'CourseMeasurement', entityId: 'meas-1' }),
      }),
    );
  });

  it('does not build the pdf when the download permission is denied', async () => {
    permissionChecker.assertAllowedOnResource.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(
      useCase.execute({ measurementId: 'meas-1', actorId: 'other-teacher' }),
    ).rejects.toThrow(ForbiddenError);

    expect(generate.execute).not.toHaveBeenCalled();
    expect(pdfGenerator.generate).not.toHaveBeenCalled();
  });

  it('rejects an unknown measurement', async () => {
    repository.findById.mockResolvedValue(null);

    await expect(
      useCase.execute({ measurementId: 'missing', actorId: 'teacher-1' }),
    ).rejects.toThrow(CourseMeasurementNotFoundError);
  });
});
