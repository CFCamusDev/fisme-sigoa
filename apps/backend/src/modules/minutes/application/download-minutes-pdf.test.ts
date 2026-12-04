import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import { Minutes } from '../domain/entities/minutes.js';
import { MinutesContribution } from '../domain/entities/minutes-contribution.js';
import { MinutesIdNotFoundError } from '../domain/errors/index.js';
import type {
  MinutesContributionRepository,
  MinutesPdfGenerator,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesTemplateReader,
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
  let permissionChecker: MockProxy<MinutesPermissionChecker>;
  let pdfGenerator: MockProxy<MinutesPdfGenerator>;
  let useCase: DownloadMinutesPdfUseCase;
  const samplePdf = Buffer.from('%PDF-1.4\nActa');

  beforeEach(() => {
    minutesRepository = mock<MinutesRepository>();
    contributionRepository = mock<MinutesContributionRepository>();
    templateReader = mock<MinutesTemplateReader>();
    permissionChecker = mock<MinutesPermissionChecker>();
    pdfGenerator = mock<MinutesPdfGenerator>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    minutesRepository.findById.mockResolvedValue(createMinutesFixture());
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
});
