import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { createImprovementAnnexPdfGenerator } from './improvement-annex-pdf-adapter.js';
import { ImprovementAnnexTemplateNotPublishedError } from './modules/improvement/index.js';
import {
  TemplateNotFoundError,
  TemplateVersionNotFoundError,
  type GenerateAnnexPdfUseCase,
} from './modules/templates/index.js';

const input = {
  actorId: 'actor-1',
  ip: '127.0.0.1',
  fileLabel: 'plan-mejora-2027',
  data: { scalars: { 'plan.semester': '2027-I y 2027-II' }, collections: {} },
  subject: {
    entity: 'ImprovementPlan' as const,
    entityId: 'plan-1',
    metadata: { year: 2027 },
  },
};

describe('createImprovementAnnexPdfGenerator (HU-068)', () => {
  it('uses the FO-04 template, skips the global permission check and returns the pdf', async () => {
    const generateAnnexPdfUseCase = mock<GenerateAnnexPdfUseCase>();
    generateAnnexPdfUseCase.execute.mockResolvedValue({
      pdf: Buffer.from('%PDF-1.4'),
      fileName: 'fo-04-plan-mejora-2027-v1.pdf',
      templateCode: 'FO-04',
      versionNumber: 1,
    });

    const result =
      await createImprovementAnnexPdfGenerator(generateAnnexPdfUseCase).generate(input);

    expect(result.fileName).toBe('fo-04-plan-mejora-2027-v1.pdf');
    expect(generateAnnexPdfUseCase.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        annexCode: 'FO-04',
        permissionVerifiedOnResource: true,
        subject: input.subject,
      }),
    );
  });

  it('translates a missing published template into a typed conflict', async () => {
    for (const error of [new TemplateNotFoundError(), new TemplateVersionNotFoundError('x')]) {
      const generateAnnexPdfUseCase = mock<GenerateAnnexPdfUseCase>();
      generateAnnexPdfUseCase.execute.mockRejectedValue(error);

      await expect(
        createImprovementAnnexPdfGenerator(generateAnnexPdfUseCase).generate(input),
      ).rejects.toBeInstanceOf(ImprovementAnnexTemplateNotPublishedError);
    }
  });

  it('propagates other errors unchanged', async () => {
    const generateAnnexPdfUseCase = mock<GenerateAnnexPdfUseCase>();
    generateAnnexPdfUseCase.execute.mockRejectedValue(new Error('boom'));

    await expect(
      createImprovementAnnexPdfGenerator(generateAnnexPdfUseCase).generate(input),
    ).rejects.toThrow('boom');
  });
});
