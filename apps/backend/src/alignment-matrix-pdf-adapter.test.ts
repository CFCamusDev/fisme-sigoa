import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { createAlignmentMatrixPdfGenerator } from './alignment-matrix-pdf-adapter.js';
import { AlignmentTemplateNotPublishedError } from './modules/measurement/index.js';
import {
  TemplateNotFoundError,
  TemplateVersionNotFoundError,
  type GenerateAnnexPdfUseCase,
} from './modules/templates/index.js';

describe('createAlignmentMatrixPdfGenerator', () => {
  it('passes the annex code FO-08, the data and the subject', async () => {
    const generateAnnexPdfUseCase = mock<GenerateAnnexPdfUseCase>();
    generateAnnexPdfUseCase.execute.mockResolvedValue({
      pdf: Buffer.from('%PDF-1.4'),
      fileName: 'anexo-8-plan-4-v1.pdf',
      templateCode: 'FO-08',
      versionNumber: 1,
    });

    const generator = createAlignmentMatrixPdfGenerator(generateAnnexPdfUseCase);
    const result = await generator.generate({
      actorId: 'actor-1',
      ip: '127.0.0.1',
      fileLabel: 'anexo-8-plan-4-v1',
      data: {
        scalars: {},
        collections: {
          attributes: [{ 'attributes.code': 'AG-C01' }],
          courses: [{ 'courses.code': 'SI-101' }],
          'courses[0].attributes': [{ 'courses.mark': 'X' }],
        },
      },
      subject: {
        entity: 'AlignmentMatrix',
        entityId: 'matrix-1',
        metadata: { planVersion: 1 },
      },
    });

    expect(result).toEqual({
      pdf: Buffer.from('%PDF-1.4'),
      fileName: 'anexo-8-plan-4-v1.pdf',
    });
    expect(generateAnnexPdfUseCase.execute).toHaveBeenCalledWith({
      actorId: 'actor-1',
      ip: '127.0.0.1',
      annexCode: 'FO-08',
      fileLabel: 'anexo-8-plan-4-v1',
      data: {
        scalars: {},
        collections: {
          attributes: [{ 'attributes.code': 'AG-C01' }],
          courses: [{ 'courses.code': 'SI-101' }],
          'courses[0].attributes': [{ 'courses.mark': 'X' }],
        },
      },
      subject: {
        entity: 'AlignmentMatrix',
        entityId: 'matrix-1',
        metadata: { planVersion: 1 },
      },
    });
  });

  it('converts a missing template or published version into AlignmentTemplateNotPublishedError', async () => {
    const generateAnnexPdfUseCase = mock<GenerateAnnexPdfUseCase>();
    const generator = createAlignmentMatrixPdfGenerator(generateAnnexPdfUseCase);

    generateAnnexPdfUseCase.execute.mockRejectedValueOnce(new TemplateNotFoundError('FO-08'));
    await expect(
      generator.generate({
        actorId: 'actor-1',
        fileLabel: 'anexo-8',
        data: { scalars: {}, collections: {} },
        subject: { entity: 'AlignmentMatrix', entityId: 'm1', metadata: {} },
      }),
    ).rejects.toThrow(AlignmentTemplateNotPublishedError);

    generateAnnexPdfUseCase.execute.mockRejectedValueOnce(new TemplateVersionNotFoundError('v1'));
    await expect(
      generator.generate({
        actorId: 'actor-1',
        fileLabel: 'anexo-8',
        data: { scalars: {}, collections: {} },
        subject: { entity: 'AlignmentMatrix', entityId: 'm1', metadata: {} },
      }),
    ).rejects.toThrow(AlignmentTemplateNotPublishedError);
  });
});
