import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { createAnnex11PdfGenerator } from './annex-11-pdf-adapter.js';
import { Annex11TemplateNotPublishedError } from './modules/measurement/index.js';
import {
  TemplateNotFoundError,
  TemplateVersionNotFoundError,
  type GenerateAnnexPdfUseCase,
} from './modules/templates/index.js';

const INPUT = {
  actorId: 'actor-1',
  ip: '127.0.0.1',
  fileLabel: 'anexo-11-2026-I',
  data: { scalars: { 'course.name': 'Programación' }, collections: {} },
  subject: {
    entity: 'CourseMeasurement' as const,
    entityId: 'meas-1',
    metadata: { students: 2 },
  },
};

describe('createAnnex11PdfGenerator', () => {
  it('passes the annex code FO-11, the data and the subject', async () => {
    const generateAnnexPdfUseCase = mock<GenerateAnnexPdfUseCase>();
    generateAnnexPdfUseCase.execute.mockResolvedValue({
      pdf: Buffer.from('%PDF-1.4'),
      fileName: 'anexo-11-2026-i-v1.pdf',
      templateCode: 'FO-11',
      versionNumber: 1,
    });

    const result = await createAnnex11PdfGenerator(generateAnnexPdfUseCase).generate(INPUT);

    expect(result).toEqual({ pdf: Buffer.from('%PDF-1.4'), fileName: 'anexo-11-2026-i-v1.pdf' });
    expect(generateAnnexPdfUseCase.execute).toHaveBeenCalledWith({
      actorId: 'actor-1',
      ip: '127.0.0.1',
      annexCode: 'FO-11',
      permissionVerifiedOnResource: true,
      fileLabel: 'anexo-11-2026-I',
      data: INPUT.data,
      subject: INPUT.subject,
    });
  });

  it('converts a missing template or published version into Annex11TemplateNotPublishedError', async () => {
    const generateAnnexPdfUseCase = mock<GenerateAnnexPdfUseCase>();
    const generator = createAnnex11PdfGenerator(generateAnnexPdfUseCase);

    generateAnnexPdfUseCase.execute.mockRejectedValueOnce(new TemplateNotFoundError('FO-11'));
    await expect(generator.generate(INPUT)).rejects.toThrow(Annex11TemplateNotPublishedError);

    generateAnnexPdfUseCase.execute.mockRejectedValueOnce(
      new TemplateVersionNotFoundError('FO-11'),
    );
    await expect(generator.generate(INPUT)).rejects.toThrow(Annex11TemplateNotPublishedError);
  });

  it('lets any other error through', async () => {
    const generateAnnexPdfUseCase = mock<GenerateAnnexPdfUseCase>();
    generateAnnexPdfUseCase.execute.mockRejectedValueOnce(new Error('boom'));

    await expect(
      createAnnex11PdfGenerator(generateAnnexPdfUseCase).generate(INPUT),
    ).rejects.toThrow('boom');
  });
});
