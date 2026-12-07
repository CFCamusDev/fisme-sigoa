import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import {
  AlignmentMatrixNotFoundError,
  AlignmentTemplateNotPublishedError,
} from '../domain/errors/alignment-errors.js';
import type { AlignmentMarkRepository } from '../domain/ports/alignment-mark-repository.js';
import type { AlignmentMatrixPdfGenerator } from '../domain/ports/alignment-matrix-pdf-generator.js';
import type { AlignmentMatrixRepository } from '../domain/ports/alignment-matrix-repository.js';
import type { AlignmentPermissionChecker } from '../domain/ports/alignment-permission-checker.js';
import type { AlignmentSourceReader } from '../domain/ports/alignment-source-reader.js';
import { AlignmentMarkScale } from '../domain/value-objects/alignment-mark-scale.js';
import { ExportAlignmentMatrixPdfUseCase } from './export-alignment-matrix-pdf.js';

describe('ExportAlignmentMatrixPdfUseCase', () => {
  let matrixRepository: MockProxy<AlignmentMatrixRepository>;
  let markRepository: MockProxy<AlignmentMarkRepository>;
  let sourceReader: MockProxy<AlignmentSourceReader>;
  let permissionChecker: MockProxy<AlignmentPermissionChecker>;
  let pdfGenerator: MockProxy<AlignmentMatrixPdfGenerator>;
  let useCase: ExportAlignmentMatrixPdfUseCase;

  beforeEach(() => {
    matrixRepository = mock<AlignmentMatrixRepository>();
    markRepository = mock<AlignmentMarkRepository>();
    sourceReader = mock<AlignmentSourceReader>();
    permissionChecker = mock<AlignmentPermissionChecker>();
    pdfGenerator = mock<AlignmentMatrixPdfGenerator>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    matrixRepository.findById.mockResolvedValue({
      id: 'matrix-1',
      studyPlanId: 'plan-1',
      catalogVersionId: 'cat-1',
      markScale: AlignmentMarkScale.create(['X']),
      createdBy: 'actor-0',
      updatedBy: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    });
    sourceReader.findStudyPlan.mockResolvedValue({
      id: 'plan-1',
      programId: 'prog-1',
      curriculumNumber: 4,
      version: 2,
      status: 'CURRENT',
    });
    sourceReader.findCatalogVersion.mockResolvedValue({ id: 'cat-1', number: 1 });
    sourceReader.listCourses.mockResolvedValue([
      { id: 'course-1', cycle: 1, code: 'SI-101', name: 'Algoritmos', credits: 4 },
      { id: 'course-2', cycle: 1, code: 'SI-102', name: 'Estructuras', credits: 4 },
    ]);
    sourceReader.listAttributes.mockResolvedValue([
      { id: 'attr-1', code: 'AG-C01', name: 'Atributo 1', order: 1 },
      { id: 'attr-2', code: 'AG-C02', name: 'Atributo 2', order: 2 },
    ]);
    markRepository.listByMatrix.mockResolvedValue([
      {
        id: 'mark-1',
        matrixId: 'matrix-1',
        courseId: 'course-1',
        attributeId: 'attr-2',
        mark: 'X',
        createdBy: 'actor-0',
        updatedBy: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      },
    ]);
    pdfGenerator.generate.mockResolvedValue({
      pdf: Buffer.from('%PDF-1.4'),
      fileName: 'anexo-8-plan-4-v2.pdf',
    });

    useCase = new ExportAlignmentMatrixPdfUseCase({
      matrixRepository,
      markRepository,
      sourceReader,
      permissionChecker,
      pdfGenerator,
    });
  });

  it('renders the template data with one mark per course and attribute', async () => {
    const result = await useCase.execute({
      matrixId: 'matrix-1',
      actorId: 'actor-1',
      ip: '127.0.0.1',
    });

    expect(result.fileName).toBe('anexo-8-plan-4-v2.pdf');
    expect(pdfGenerator.generate).toHaveBeenCalledWith({
      actorId: 'actor-1',
      ip: '127.0.0.1',
      fileLabel: 'anexo-8-plan-4-v2',
      subject: {
        entity: 'AlignmentMatrix',
        entityId: 'matrix-1',
        metadata: {
          planVersion: 2,
          catalogVersion: 1,
          courses: 2,
          attributes: 2,
          marks: 1,
        },
      },
      data: {
        scalars: {},
        collections: {
          attributes: [
            { 'attributes.code': 'AG-C01', 'attributes.name': 'Atributo 1' },
            { 'attributes.code': 'AG-C02', 'attributes.name': 'Atributo 2' },
          ],
          courses: [
            {
              'courses.number': '1',
              'courses.cycle': '1',
              'courses.code': 'SI-101',
              'courses.name': 'Algoritmos',
              'courses.credits': '4',
            },
            {
              'courses.number': '2',
              'courses.cycle': '1',
              'courses.code': 'SI-102',
              'courses.name': 'Estructuras',
              'courses.credits': '4',
            },
          ],
          'courses[0].attributes': [{ 'courses.mark': '' }, { 'courses.mark': 'X' }],
          'courses[1].attributes': [{ 'courses.mark': '' }, { 'courses.mark': '' }],
        },
      },
    });
  });

  it('denies without matriz.ver', async () => {
    permissionChecker.assertAllowed.mockRejectedValueOnce(new ForbiddenError());

    await expect(useCase.execute({ matrixId: 'matrix-1', actorId: 'actor-1' })).rejects.toThrow(
      ForbiddenError,
    );
    expect(pdfGenerator.generate).not.toHaveBeenCalled();
  });

  it('rejects when matrix does not exist or FO-08 has no published version', async () => {
    matrixRepository.findById.mockResolvedValueOnce(null);

    await expect(useCase.execute({ matrixId: 'missing', actorId: 'actor-1' })).rejects.toThrow(
      AlignmentMatrixNotFoundError,
    );

    pdfGenerator.generate.mockRejectedValueOnce(new AlignmentTemplateNotPublishedError());

    await expect(useCase.execute({ matrixId: 'matrix-1', actorId: 'actor-1' })).rejects.toThrow(
      AlignmentTemplateNotPublishedError,
    );
  });
});
