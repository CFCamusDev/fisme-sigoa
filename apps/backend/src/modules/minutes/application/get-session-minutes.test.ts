import { describe, expect, it } from 'vitest';
import { mock } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import { Minutes } from '../domain/entities/minutes.js';
import { MinutesContribution } from '../domain/entities/minutes-contribution.js';
import { MinutesNotFoundError } from '../domain/errors/index.js';
import type {
  MinutesCatalogReader,
  MinutesCommitteeReader,
  MinutesContributionRepository,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesTemplateReader,
} from '../domain/ports/index.js';
import { MinutesNumber } from '../domain/value-objects/minutes-number.js';
import { GetSessionMinutesUseCase } from './get-session-minutes.js';
import { CommitteeMinutesSubmitBlockersResolver } from './submit-blockers-resolver.js';

const NOW = new Date('2026-12-11T10:00:00.000Z');
const TEMPLATE = { id: 'tv-2', number: 2, templateCode: 'ACTA', templateName: 'Acta de sesión' };

function buildMinutes(): Minutes {
  return Minutes.createDraft({
    id: 'min-1',
    sessionId: 'sess-1',
    programId: 'prog-1',
    number: MinutesNumber.of({ programCode: 'EPIS', year: 2026, sequence: 1 }),
    templateVersionId: 'tv-2',
    content: {
      schemaVersion: 1,
      general: {
        sessionDate: '2026-12-10',
        startTime: '10:00',
        modality: 'IN_PERSON',
        meetingUrl: null,
        recordingUrl: null,
        convenedBy: 'Persona Convocante',
      },
      agenda: [],
      attendees: [],
      results: [],
    },
    createdBy: 'user-1',
    createdAt: NOW,
  });
}

function setup() {
  const minutesRepository = mock<MinutesRepository>();
  const contributionRepository = mock<MinutesContributionRepository>();
  const templateReader = mock<MinutesTemplateReader>();
  const catalogReader = mock<MinutesCatalogReader>();
  catalogReader.listTargets.mockResolvedValue([
    { kind: 'AG', code: 'AG-C01', title: 'Conocimientos' },
  ]);
  const permissionChecker = mock<MinutesPermissionChecker>();
  const useCase = new GetSessionMinutesUseCase({
    submitBlockersResolver: { resolve: async () => [] },
    minutesRepository,
    contributionRepository,
    templateReader,
    catalogReader,
    permissionChecker,
  });
  return {
    useCase,
    minutesRepository,
    contributionRepository,
    templateReader,
    catalogReader,
    permissionChecker,
  };
}

const query = { actorId: 'user-1', sessionId: 'sess-1' };

describe('GetSessionMinutesUseCase', () => {
  it('returns the minutes with the template version used', async () => {
    const {
      useCase,
      minutesRepository,
      contributionRepository,
      templateReader,
      permissionChecker,
    } = setup();
    minutesRepository.findBySessionId.mockResolvedValue(buildMinutes());
    contributionRepository.listByMinutesId.mockResolvedValue([
      MinutesContribution.create({
        id: 'c-1',
        minutesId: 'min-1',
        kind: 'OPEN_QUESTION',
        code: 'oq-1',
        heading: '¿Qué mejorarías?',
        text: '1. Más prácticas',
        order: 1,
        createdBy: 'user-1',
        createdAt: NOW,
      }),
    ]);
    templateReader.findVersionSummary.mockResolvedValue(TEMPLATE);

    const dto = await useCase.execute(query);

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'user-1',
      permission: 'acta.ver',
      scope: 'GLOBAL',
    });
    expect(templateReader.findVersionSummary).toHaveBeenCalledWith('tv-2');
    expect(dto).toMatchObject({
      id: 'min-1',
      number: 'AM-EPIS-01/2026',
      status: 'DRAFT',
      templateVersion: TEMPLATE,
    });
    expect(dto.contributions).toHaveLength(1);
    expect(dto.updatedAt).toBe(NOW.toISOString());
    expect(dto.contributionTargets).toEqual([
      { kind: 'AG', code: 'AG-C01', title: 'Conocimientos' },
    ]);
  });

  it('offers no contribution targets when the minutes is not a draft', async () => {
    const { useCase, minutesRepository, contributionRepository, templateReader, catalogReader } =
      setup();
    const draft = buildMinutes();
    const signed = Minutes.restore({
      id: draft.id,
      sessionId: draft.sessionId,
      programId: draft.programId,
      year: draft.year,
      sequence: draft.sequence,
      number: draft.number,
      status: 'SIGNED',
      templateVersionId: draft.templateVersionId,
      content: draft.content,
      reviewSnapshot: null,
      returnComment: null,
      signature: null,
      correctedMinutesId: null,
      correctionReason: null,
      replacedByMinutesId: null,
      createdBy: draft.createdBy,
      createdAt: draft.createdAt,
      updatedAt: draft.updatedAt,
    });
    minutesRepository.findBySessionId.mockResolvedValue(signed);
    contributionRepository.listByMinutesId.mockResolvedValue([]);
    templateReader.findVersionSummary.mockResolvedValue(TEMPLATE);

    const dto = await useCase.execute(query);

    expect(dto.contributionTargets).toEqual([]);
    expect(catalogReader.listTargets).not.toHaveBeenCalled();
  });

  it('denies the query without reading anything when the permission is missing', async () => {
    const { useCase, minutesRepository, permissionChecker } = setup();
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(useCase.execute(query)).rejects.toBeInstanceOf(ForbiddenError);
    expect(minutesRepository.findBySessionId).not.toHaveBeenCalled();
  });

  it('fails with not found when the session has no minutes', async () => {
    const { useCase, minutesRepository } = setup();
    minutesRepository.findBySessionId.mockResolvedValue(null);

    await expect(useCase.execute(query)).rejects.toBeInstanceOf(MinutesNotFoundError);
  });

  it('fails with not found when the template version no longer resolves', async () => {
    const { useCase, minutesRepository, contributionRepository, templateReader } = setup();
    minutesRepository.findBySessionId.mockResolvedValue(buildMinutes());
    contributionRepository.listByMinutesId.mockResolvedValue([]);
    templateReader.findVersionSummary.mockResolvedValue(null);

    await expect(useCase.execute(query)).rejects.toBeInstanceOf(MinutesNotFoundError);
  });
});

describe('GetSessionMinutesUseCase submit blockers (HU-092)', () => {
  const COMMITTEE = {
    committeeId: 'c-1',
    members: [
      {
        memberId: 'm-1',
        fullName: 'Ana Prueba',
        degree: 'Mg.',
        position: 'PRESIDENT' as const,
        userId: null,
      },
    ],
  };

  function setupWithCommittee(committee: typeof COMMITTEE | null) {
    const { useCase: _unused, ...base } = setup();
    const committeeReader = mock<MinutesCommitteeReader>();
    committeeReader.findInForceForSession.mockResolvedValue(committee);
    const useCase = new GetSessionMinutesUseCase({
      submitBlockersResolver: new CommitteeMinutesSubmitBlockersResolver(committeeReader),
      minutesRepository: base.minutesRepository,
      contributionRepository: base.contributionRepository,
      templateReader: base.templateReader,
      catalogReader: base.catalogReader,
      permissionChecker: base.permissionChecker,
    });
    base.minutesRepository.findBySessionId.mockResolvedValue(buildMinutes());
    base.contributionRepository.listByMinutesId.mockResolvedValue([]);
    base.templateReader.findVersionSummary.mockResolvedValue(TEMPLATE);
    return { useCase, committeeReader };
  }

  it('reports COMMITTEE_MISSING for a draft without a committee in force', async () => {
    const { useCase, committeeReader } = setupWithCommittee(null);

    const dto = await useCase.execute(query);

    expect(dto.submitBlockers).toEqual(['COMMITTEE_MISSING']);
    expect(committeeReader.findInForceForSession).toHaveBeenCalledWith('prog-1', 'sess-1');
  });

  it('returns no blockers when a committee is in force', async () => {
    const { useCase } = setupWithCommittee(COMMITTEE);

    const dto = await useCase.execute(query);

    expect(dto.submitBlockers).toEqual([]);
  });
});
