import { describe, expect, it, vi } from 'vitest';
import { createMinutesPdfGenerator } from './minutes-pdf-adapter.js';
import type { GenerateAnnexPdfUseCase } from './modules/templates/index.js';

describe('createMinutesPdfGenerator (T-047-03)', () => {
  it('forwards templateVersionId, render data, fileLabel and audit subject to GenerateAnnexPdfUseCase', async () => {
    const samplePdf = Buffer.from('%PDF-1.4\nMinutes');
    const execute = vi.fn().mockResolvedValue({
      pdf: samplePdf,
      fileName: 'acta-am-epis-01-2026-v1.pdf',
      templateCode: 'ACTA',
      versionNumber: 1,
    });
    const fakeUseCase = { execute } as unknown as GenerateAnnexPdfUseCase;
    const adapter = createMinutesPdfGenerator(fakeUseCase);

    const result = await adapter.generate({
      actorId: 'user-1',
      ip: '127.0.0.1',
      templateVersionId: 'tv-acta-1',
      data: {
        scalars: { 'minutes.number': 'AM-EPIS-01/2026' },
        collections: { agenda: [{ number: '1', item: 'Revisión' }] },
      },
      fileLabel: 'AM-EPIS-01/2026',
      subject: {
        entity: 'Minutes',
        entityId: 'min-1',
        metadata: { number: 'AM-EPIS-01/2026', status: 'DRAFT', templateVersion: 1 },
      },
    });

    expect(execute).toHaveBeenCalledWith({
      actorId: 'user-1',
      ip: '127.0.0.1',
      templateVersionId: 'tv-acta-1',
      data: {
        scalars: { 'minutes.number': 'AM-EPIS-01/2026' },
        collections: { agenda: [{ number: '1', item: 'Revisión' }] },
      },
      fileLabel: 'AM-EPIS-01/2026',
      subject: {
        entity: 'Minutes',
        entityId: 'min-1',
        metadata: { number: 'AM-EPIS-01/2026', status: 'DRAFT', templateVersion: 1 },
      },
    });
    expect(result).toEqual({
      pdf: samplePdf,
      fileName: 'acta-am-epis-01-2026-v1.pdf',
      templateCode: 'ACTA',
      versionNumber: 1,
    });
  });

  it('forwards documentDate and deterministicSeed when provided (HU-096, T-096-54)', async () => {
    const samplePdf = Buffer.from('%PDF-1.4\nMinutes');
    const execute = vi.fn().mockResolvedValue({
      pdf: samplePdf,
      fileName: 'acta-am-epis-01-2026-v1.pdf',
      templateCode: 'ACTA',
      versionNumber: 1,
    });
    const fakeUseCase = { execute } as unknown as GenerateAnnexPdfUseCase;
    const adapter = createMinutesPdfGenerator(fakeUseCase);
    const frozenDate = new Date('2026-12-10T15:00:00.000Z');

    await adapter.generate({
      actorId: 'user-1',
      templateVersionId: 'tv-acta-1',
      data: { scalars: {}, collections: {} },
      fileLabel: 'AM-EPIS-01/2026',
      subject: {
        entity: 'Minutes',
        entityId: 'min-1',
        metadata: { number: 'AM-EPIS-01/2026', status: 'IN_REVIEW', templateVersion: 1 },
      },
      documentDate: frozenDate,
      deterministicSeed: 'min-1:2026-12-10T15:00:00.000Z',
    });

    expect(execute).toHaveBeenCalledWith(
      expect.objectContaining({
        documentDate: frozenDate,
        deterministicSeed: 'min-1:2026-12-10T15:00:00.000Z',
      }),
    );
  });
});
