import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import { Minutes, type MinutesStatus } from '../domain/entities/minutes.js';
import { MinutesIdNotFoundError } from '../domain/errors/index.js';
import type {
  MinutesCatalogReader,
  MinutesContributionRepository,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesTemplateReader,
} from '../domain/ports/index.js';
import { GetMinutesByIdUseCase } from './get-minutes-by-id.js';

const NOW = new Date('2026-12-11T10:00:00.000Z');
const TEMPLATE = { id: 'tv-2', number: 2, templateCode: 'ACTA', templateName: 'Acta de sesión' };

function buildMinutes(status: MinutesStatus, replacedByMinutesId: string | null = null): Minutes {
  return Minutes.restore({
    id: 'min-1',
    sessionId: 'sess-1',
    programId: 'prog-1',
    year: 2026,
    sequence: 1,
    number: 'AM-EPIS-01/2026',
    status,
    templateVersionId: 'tv-2',
    content: {
      schemaVersion: 1,
      general: {
        sessionDate: '2026-12-10',
        startTime: '10:00',
        modality: 'IN_PERSON',
        meetingUrl: null,
        recordingUrl: null,
        convenedBy: 'Presidente del Comité',
      },
      agenda: [],
      attendees: [],
      results: [],
    },
    reviewSnapshot: null,
    returnComment: null,
    signature: null,
    correctedMinutesId: null,
    correctionReason: null,
    replacedByMinutesId,
    createdBy: 'user-1',
    createdAt: NOW,
    updatedAt: NOW,
  });
}

function setup(minutes: Minutes | null) {
  const minutesRepository = mock<MinutesRepository>();
  const contributionRepository = mock<MinutesContributionRepository>();
  const templateReader = mock<MinutesTemplateReader>();
  const catalogReader = mock<MinutesCatalogReader>();
  const permissionChecker = mock<MinutesPermissionChecker>();
  minutesRepository.findById.mockResolvedValue(minutes);
  contributionRepository.listByMinutesId.mockResolvedValue([]);
  templateReader.findVersionSummary.mockResolvedValue(TEMPLATE);
  catalogReader.listTargets.mockResolvedValue([]);
  const useCase = new GetMinutesByIdUseCase({
    submitBlockersResolver: { resolve: async () => [] },
    minutesRepository,
    contributionRepository,
    templateReader,
    catalogReader,
    permissionChecker,
  });
  return { useCase, permissionChecker, minutesRepository };
}

describe('GetMinutesByIdUseCase', () => {
  it('returns a voided original with the link to its correction', async () => {
    const { useCase, permissionChecker } = setup(buildMinutes('VOIDED', 'min-2'));

    const dto = await useCase.execute({ actorId: 'user-1', minutesId: 'min-1' });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'user-1',
      permission: 'acta.ver',
      scope: 'GLOBAL',
    });
    expect(dto.status).toBe('VOIDED');
    expect(dto.replacedByMinutesId).toBe('min-2');
    expect(dto.correctionReason).toBeNull();
  });

  it('rejects a denied permission without reading the minutes', async () => {
    const { useCase, permissionChecker, minutesRepository } = setup(buildMinutes('SIGNED'));
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(useCase.execute({ actorId: 'user-1', minutesId: 'min-1' })).rejects.toBeInstanceOf(
      ForbiddenError,
    );

    expect(minutesRepository.findById).not.toHaveBeenCalled();
  });

  it('returns the frozen evidences and the omitted count in the review snapshot (INC-4)', async () => {
    const withEvidences = Minutes.restore({
      id: 'min-1',
      sessionId: 'sess-1',
      programId: 'prog-1',
      year: 2026,
      sequence: 1,
      number: 'AM-EPIS-01/2026',
      status: 'IN_REVIEW',
      templateVersionId: 'tv-2',
      content: {
        schemaVersion: 1,
        general: {
          sessionDate: '2026-12-10',
          startTime: '10:00',
          modality: 'IN_PERSON',
          meetingUrl: null,
          recordingUrl: null,
          convenedBy: 'Presidente del Comité',
        },
        agenda: [],
        attendees: [],
        results: [],
      },
      reviewSnapshot: {
        frozenAt: NOW.toISOString(),
        committeeId: 'com-1',
        signers: [
          {
            memberId: 'mem-1',
            fullName: 'Dra. Ana Paredes',
            degree: 'Dra.',
            position: 'PRESIDENT',
            userId: 'user-1',
          },
        ],
        results: [],
        evidences: [
          {
            evidenceId: 'ev-1',
            order: 1,
            kind: 'PHOTO',
            description: 'Foto de la sesión',
            fileName: 'foto.jpg',
            mimeType: 'image/jpeg',
            sizeBytes: 2048,
            sha256: 'a'.repeat(64),
          },
        ],
        omittedEvidenceCount: 2,
      },
      returnComment: null,
      signature: null,
      correctedMinutesId: null,
      correctionReason: null,
      replacedByMinutesId: null,
      createdBy: 'user-1',
      createdAt: NOW,
      updatedAt: NOW,
    });
    const { useCase } = setup(withEvidences);

    const dto = await useCase.execute({ actorId: 'user-1', minutesId: 'min-1' });

    expect(dto.reviewSnapshot?.evidences).toEqual([
      {
        evidenceId: 'ev-1',
        order: 1,
        description: 'Foto de la sesión',
        fileName: 'foto.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 2048,
      },
    ]);
    expect(dto.reviewSnapshot?.omittedEvidenceCount).toBe(2);
  });

  it('defaults the evidences to an empty list for a snapshot frozen before HU-093 (INC-4)', async () => {
    const legacySnapshot = Minutes.restore({
      id: 'min-1',
      sessionId: 'sess-1',
      programId: 'prog-1',
      year: 2026,
      sequence: 1,
      number: 'AM-EPIS-01/2026',
      status: 'SIGNED',
      templateVersionId: 'tv-2',
      content: {
        schemaVersion: 1,
        general: {
          sessionDate: '2026-12-10',
          startTime: '10:00',
          modality: 'IN_PERSON',
          meetingUrl: null,
          recordingUrl: null,
          convenedBy: 'Presidente del Comité',
        },
        agenda: [],
        attendees: [],
        results: [],
      },
      reviewSnapshot: {
        frozenAt: NOW.toISOString(),
        committeeId: 'com-1',
        signers: [
          {
            memberId: 'mem-1',
            fullName: 'Dra. Ana Paredes',
            degree: 'Dra.',
            position: 'PRESIDENT',
            userId: 'user-1',
          },
        ],
        results: [],
      },
      returnComment: null,
      signature: null,
      correctedMinutesId: null,
      correctionReason: null,
      replacedByMinutesId: null,
      createdBy: 'user-1',
      createdAt: NOW,
      updatedAt: NOW,
    });
    const { useCase } = setup(legacySnapshot);

    const dto = await useCase.execute({ actorId: 'user-1', minutesId: 'min-1' });

    expect(dto.reviewSnapshot?.evidences).toEqual([]);
    expect(dto.reviewSnapshot?.omittedEvidenceCount).toBe(0);
  });

  it('rejects unknown minutes', async () => {
    const { useCase } = setup(null);

    await expect(useCase.execute({ actorId: 'user-1', minutesId: 'x' })).rejects.toBeInstanceOf(
      MinutesIdNotFoundError,
    );
  });
});
