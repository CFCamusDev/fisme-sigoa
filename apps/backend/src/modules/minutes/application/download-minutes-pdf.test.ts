import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import { Minutes } from '../domain/entities/minutes.js';
import { MinutesContribution } from '../domain/entities/minutes-contribution.js';
import {
  MinutesEvidenceIntegrityError,
  MinutesEvidenceUnavailableError,
  MinutesIdNotFoundError,
} from '../domain/errors/index.js';
import type {
  MinutesContributionRepository,
  MinutesPdfGenerator,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesTemplateReader,
  SessionEvidenceReader,
} from '../domain/ports/index.js';
import { MinutesNumber } from '../domain/value-objects/minutes-number.js';
import { DownloadMinutesPdfUseCase } from './download-minutes-pdf.js';

const NOW = new Date('2026-12-10T15:00:00.000Z');

function createMinutesFixture(templateVersionId = 'tv-acta-2'): Minutes {
  return Minutes.createDraft({
    id: 'min-1',
    sessionId: 'sess-1',
    programId: 'prog-1',
    number: MinutesNumber.of({ programCode: 'EPIS', year: 2026, sequence: 1 }),
    templateVersionId,
    content: {
      schemaVersion: 1,
      general: {
        sessionDate: '2026-12-10',
        startTime: '10:00',
        modality: 'VIRTUAL',
        meetingUrl: 'https://meet.example.test/1',
        recordingUrl: null,
        convenedBy: 'Dirección EPIS',
      },
      agenda: [{ number: 1, item: 'Revisión de resultados' }],
      attendees: [{ number: 1, name: 'Ana Prueba', role: 'Presidente' }],
      results: [],
    },
    createdBy: 'user-1',
    createdAt: NOW,
  });
}

describe('DownloadMinutesPdfUseCase (T-047-07, RF-047)', () => {
  let minutesRepository: MockProxy<MinutesRepository>;
  let contributionRepository: MockProxy<MinutesContributionRepository>;
  let templateReader: MockProxy<MinutesTemplateReader>;
  let sessionEvidenceReader: MockProxy<SessionEvidenceReader>;
  let permissionChecker: MockProxy<MinutesPermissionChecker>;
  let pdfGenerator: MockProxy<MinutesPdfGenerator>;
  let useCase: DownloadMinutesPdfUseCase;
  const samplePdf = Buffer.from('%PDF-1.4\nActa');

  beforeEach(() => {
    minutesRepository = mock<MinutesRepository>();
    contributionRepository = mock<MinutesContributionRepository>();
    templateReader = mock<MinutesTemplateReader>();
    sessionEvidenceReader = mock<SessionEvidenceReader>();
    permissionChecker = mock<MinutesPermissionChecker>();
    pdfGenerator = mock<MinutesPdfGenerator>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    minutesRepository.findById.mockResolvedValue(createMinutesFixture());
    sessionEvidenceReader.listImages.mockResolvedValue([]);
    sessionEvidenceReader.readContent.mockResolvedValue({ items: [], missingIds: [] });
    contributionRepository.listByMinutesId.mockResolvedValue([
      MinutesContribution.create({
        id: 'c-1',
        minutesId: 'min-1',
        kind: 'OE',
        code: 'OEP1',
        heading: 'OEP1 — Ética',
        text: 'Se mantiene vigente',
        order: 1,
        createdBy: 'user-1',
        createdAt: NOW,
      }),
    ]);
    templateReader.findVersionSummary.mockResolvedValue({
      id: 'tv-acta-2',
      number: 2,
      templateCode: 'ACTA',
      templateName: 'Acta de sesión',
    });
    pdfGenerator.generate.mockResolvedValue({
      pdf: samplePdf,
      fileName: 'acta-am-epis-01-2026-v2.pdf',
      templateCode: 'ACTA',
      versionNumber: 2,
    });

    useCase = new DownloadMinutesPdfUseCase({
      minutesRepository,
      contributionRepository,
      templateReader,
      sessionEvidenceReader,
      permissionChecker,
      pdfGenerator,
    });
  });

  it('renders the pdf from the template version of the minutes and audits the download', async () => {
    const result = await useCase.execute({
      actorId: 'user-1',
      ip: '127.0.0.1',
      minutesId: 'min-1',
    });

    expect(result).toEqual({
      pdf: samplePdf,
      fileName: 'acta-am-epis-01-2026-v2.pdf',
    });
    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'user-1',
      permission: 'documento.descargar',
      scope: 'GLOBAL',
    });
    expect(pdfGenerator.generate).toHaveBeenCalledWith({
      actorId: 'user-1',
      ip: '127.0.0.1',
      templateVersionId: 'tv-acta-2',
      fileLabel: 'AM-EPIS-01/2026',
      data: expect.objectContaining({
        scalars: expect.objectContaining({ 'minutes.number': 'AM-EPIS-01/2026' }),
        collections: expect.objectContaining({
          contributions: [{ code: 'OEP1', text: 'Se mantiene vigente' }],
        }),
      }),
      subject: {
        entity: 'Minutes',
        entityId: 'min-1',
        metadata: {
          number: 'AM-EPIS-01/2026',
          status: 'DRAFT',
          templateVersion: 2,
          evidences: 0,
          omittedEvidences: 0,
        },
      },
    });
  });

  it('denies the download when the user lacks the permission and reads nothing', async () => {
    permissionChecker.assertAllowed.mockRejectedValueOnce(new ForbiddenError('Sin permiso'));

    await expect(
      useCase.execute({
        actorId: 'user-2',
        minutesId: 'min-1',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(minutesRepository.findById).not.toHaveBeenCalled();
    expect(contributionRepository.listByMinutesId).not.toHaveBeenCalled();
    expect(pdfGenerator.generate).not.toHaveBeenCalled();
  });

  it('throws MinutesIdNotFoundError when the minutes do not exist', async () => {
    minutesRepository.findById.mockResolvedValueOnce(null);

    await expect(
      useCase.execute({
        actorId: 'user-1',
        minutesId: 'missing-min',
      }),
    ).rejects.toThrow(MinutesIdNotFoundError);

    expect(contributionRepository.listByMinutesId).not.toHaveBeenCalled();
    expect(pdfGenerator.generate).not.toHaveBeenCalled();
  });

  it('generates the pdf when the minutes have no contributions or signers', async () => {
    contributionRepository.listByMinutesId.mockResolvedValueOnce([]);

    const result = await useCase.execute({
      actorId: 'user-1',
      minutesId: 'min-1',
    });

    expect(result.pdf).toEqual(samplePdf);
    expect(pdfGenerator.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          collections: expect.objectContaining({
            contributions: [],
            signers: [],
            evidence: [],
          }),
        }),
      }),
    );
  });

  it('propagates errors from the pdf generator', async () => {
    pdfGenerator.generate.mockRejectedValueOnce(new Error('Chromium unavailable'));

    await expect(
      useCase.execute({
        actorId: 'user-1',
        minutesId: 'min-1',
      }),
    ).rejects.toThrow('Chromium unavailable');
  });

  it('renders the current session evidences for a draft (CA4)', async () => {
    const imgBytes = Buffer.from('draft-photo');
    sessionEvidenceReader.listImages.mockResolvedValueOnce([
      {
        id: 'ev-1',
        kind: 'PHOTO',
        description: 'Foto borrador',
        fileName: 'foto.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: imgBytes.length,
        sha256: 'a'.repeat(64),
        createdAt: NOW,
      },
    ]);
    sessionEvidenceReader.readContent.mockResolvedValueOnce({
      items: [{ evidenceId: 'ev-1', mimeType: 'image/jpeg', content: imgBytes }],
      missingIds: [],
    });

    await useCase.execute({ actorId: 'user-1', minutesId: 'min-1' });

    expect(sessionEvidenceReader.listImages).toHaveBeenCalledWith('sess-1');
    expect(pdfGenerator.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          collections: expect.objectContaining({
            evidence: [
              expect.objectContaining({
                caption: 'Vista previa: el acta está en Borrador y las evidencias pueden cambiar.',
              }),
              {
                caption: 'Foto borrador',
                url: `data:image/jpeg;base64,${imgBytes.toString('base64')}`,
              },
            ],
          }),
        }),
        subject: expect.objectContaining({
          metadata: expect.objectContaining({ evidences: 1, omittedEvidences: 0 }),
        }),
      }),
    );
  });

  it('renders frozen evidences for minutes in review or signed and ignores current session changes (CA3, CA7)', async () => {
    const frozenImg = Buffer.from('frozen-photo');
    const signed = createMinutesFixture()
      .submitForReview(
        {
          committeeId: 'com-1',
          signers: [
            {
              memberId: 'mem-1',
              fullName: 'Dra. Ana Prueba',
              degree: 'Dra.',
              position: 'PRESIDENT',
              userId: 'user-1',
            },
          ],
          evidences: [
            {
              evidenceId: 'ev-frozen',
              order: 1,
              kind: 'PHOTO',
              description: 'Foto congelada',
              fileName: 'frozen.jpg',
              mimeType: 'image/jpeg',
              sizeBytes: frozenImg.length,
              sha256: 'b'.repeat(64),
            },
          ],
          omittedEvidenceCount: 1,
        },
        NOW,
      )
      .sign(
        {
          signedBy: 'user-1',
          file: {
            provider: 'memory',
            publicId: 'signed/1.pdf',
            url: 'memory://signed/1.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 100,
            sha256: 'c'.repeat(64),
          },
        },
        NOW,
      );
    minutesRepository.findById.mockResolvedValueOnce(signed);
    sessionEvidenceReader.readContent.mockResolvedValueOnce({
      items: [{ evidenceId: 'ev-frozen', mimeType: 'image/jpeg', content: frozenImg }],
      missingIds: [],
    });

    await useCase.execute({ actorId: 'user-1', minutesId: 'min-1' });

    expect(sessionEvidenceReader.listImages).not.toHaveBeenCalled();
    expect(pdfGenerator.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          collections: expect.objectContaining({
            evidence: [
              {
                caption: 'Foto congelada',
                url: `data:image/jpeg;base64,${frozenImg.toString('base64')}`,
              },
              expect.objectContaining({
                caption:
                  '1 evidencia(s) no se incluyó(yeron) por superar el límite de cantidad o de peso.',
              }),
            ],
          }),
        }),
        subject: expect.objectContaining({
          metadata: expect.objectContaining({ evidences: 1, omittedEvidences: 1 }),
        }),
      }),
    );
  });

  it('counts missing frozen evidences as omitted without failing (D3)', async () => {
    const voided = createMinutesFixture()
      .submitForReview(
        {
          committeeId: 'com-1',
          signers: [
            {
              memberId: 'mem-1',
              fullName: 'Dra. Ana Prueba',
              degree: 'Dra.',
              position: 'PRESIDENT',
              userId: 'user-1',
            },
          ],
          evidences: [
            {
              evidenceId: 'ev-gone',
              order: 1,
              kind: 'PHOTO',
              description: 'Foto eliminada tras anular',
              fileName: 'gone.jpg',
              mimeType: 'image/jpeg',
              sizeBytes: 128,
              sha256: 'd'.repeat(64),
            },
          ],
          omittedEvidenceCount: 0,
        },
        NOW,
      )
      .sign(
        {
          signedBy: 'user-1',
          file: {
            provider: 'memory',
            publicId: 'signed/2.pdf',
            url: 'memory://signed/2.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 100,
            sha256: 'e'.repeat(64),
          },
        },
        NOW,
      )
      .voidByCorrection(NOW);
    minutesRepository.findById.mockResolvedValueOnce(voided);
    sessionEvidenceReader.readContent.mockResolvedValueOnce({
      items: [],
      missingIds: ['ev-gone'],
    });

    await useCase.execute({ actorId: 'user-1', minutesId: 'min-1' });

    expect(pdfGenerator.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        subject: expect.objectContaining({
          metadata: expect.objectContaining({ evidences: 0, omittedEvidences: 1 }),
        }),
      }),
    );
  });

  it('propagates 503 MinutesEvidenceUnavailableError without generating the pdf', async () => {
    sessionEvidenceReader.listImages.mockResolvedValueOnce([
      {
        id: 'ev-1',
        kind: 'PHOTO',
        description: 'Foto',
        fileName: 'foto.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 100,
        sha256: 'a'.repeat(64),
        createdAt: NOW,
      },
    ]);
    sessionEvidenceReader.readContent.mockRejectedValueOnce(new MinutesEvidenceUnavailableError());

    await expect(useCase.execute({ actorId: 'user-1', minutesId: 'min-1' })).rejects.toBeInstanceOf(
      MinutesEvidenceUnavailableError,
    );
    expect(pdfGenerator.generate).not.toHaveBeenCalled();
  });

  it('propagates 502 MinutesEvidenceIntegrityError without generating the pdf', async () => {
    sessionEvidenceReader.listImages.mockResolvedValueOnce([
      {
        id: 'ev-1',
        kind: 'PHOTO',
        description: 'Foto',
        fileName: 'foto.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 100,
        sha256: 'a'.repeat(64),
        createdAt: NOW,
      },
    ]);
    sessionEvidenceReader.readContent.mockRejectedValueOnce(new MinutesEvidenceIntegrityError());

    await expect(useCase.execute({ actorId: 'user-1', minutesId: 'min-1' })).rejects.toBeInstanceOf(
      MinutesEvidenceIntegrityError,
    );
    expect(pdfGenerator.generate).not.toHaveBeenCalled();
  });

  it('sends the frozen date for non draft minutes (HU-096, T-096-54)', async () => {
    const frozenMinutes = createMinutesFixture().submitForReview(
      {
        committeeId: 'com-1',
        signers: [
          {
            memberId: 'mem-1',
            fullName: 'Dra. Ana Prueba',
            degree: 'Dra.',
            position: 'PRESIDENT',
            userId: 'user-1',
          },
        ],
        evidences: [],
        omittedEvidenceCount: 0,
      },
      NOW,
    );
    minutesRepository.findById.mockResolvedValueOnce(frozenMinutes);

    await useCase.execute({ actorId: 'user-1', minutesId: 'min-1' });

    expect(pdfGenerator.generate).toHaveBeenCalledWith(
      expect.objectContaining({
        documentDate: NOW,
        deterministicSeed: `min-1:${NOW.toISOString()}`,
      }),
    );
  });

  it('keeps the clock for the draft preview (HU-096, T-096-54)', async () => {
    await useCase.execute({ actorId: 'user-1', minutesId: 'min-1' });

    const generateArg = pdfGenerator.generate.mock.calls[0]?.[0];
    expect(generateArg).toBeDefined();
    expect(generateArg?.documentDate).toBeUndefined();
    expect(generateArg?.deterministicSeed).toBeUndefined();
  });
});
