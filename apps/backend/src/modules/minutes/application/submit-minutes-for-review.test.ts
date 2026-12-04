import { describe, expect, it, vi } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { Minutes, type MinutesStatus } from '../domain/entities/minutes.js';
import {
  MinutesCommitteeNotInForceError,
  MinutesExecutionClosedError,
  MinutesIdNotFoundError,
  MinutesNotDraftError,
  MinutesStaleError,
} from '../domain/errors/index.js';
import type {
  MinutesCommitteeInForce,
  MinutesCommitteeReader,
  MinutesContributionRepository,
  MinutesEvidenceRepository,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesSource,
  MinutesSourceReader,
  MinutesTemplateReader,
  SessionEvidenceImageMetadata,
  SessionEvidenceReader,
} from '../domain/ports/index.js';
import { SubmitMinutesForReviewUseCase } from './submit-minutes-for-review.js';

const CREATED = new Date('2026-12-10T10:00:00.000Z');
const NOW = new Date('2026-12-12T09:00:00.000Z');
const SESSION_DATE = new Date('2026-12-10T00:00:00.000Z');
const TEMPLATE = { id: 'tv-1', number: 2, templateCode: 'ACTA', templateName: 'Acta de sesión' };

function buildMinutes(
  status: MinutesStatus = 'DRAFT',
  returnComment: string | null = null,
  correctedMinutesId: string | null = null,
): Minutes {
  return Minutes.restore({
    id: 'min-1',
    sessionId: 'sess-1',
    programId: 'prog-1',
    year: 2026,
    sequence: 1,
    number: 'AM-EPIS-01/2026',
    status,
    templateVersionId: 'tv-1',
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
      agenda: [{ number: 1, item: 'Revisión' }],
      attendees: [],
      results: [],
    },
    reviewSnapshot: null,
    returnComment,
    signature: null,
    correctedMinutesId,
    correctionReason: correctedMinutesId ? 'Corrección de datos' : null,
    replacedByMinutesId: null,
    createdBy: 'user-1',
    createdAt: CREATED,
    updatedAt: CREATED,
  });
}

function buildSource(executionStatus = 'IN_PROGRESS'): MinutesSource {
  return {
    sessionId: 'sess-1',
    session: { sessionDate: SESSION_DATE },
    executions: [{ status: executionStatus }],
  } as unknown as MinutesSource;
}

const COMMITTEE: MinutesCommitteeInForce = {
  committeeId: 'comm-2026',
  members: [
    {
      memberId: 'mem-1',
      fullName: 'Dra. Ana Paredes',
      degree: 'Dra.',
      position: 'PRESIDENT',
      userId: 'user-pres',
    },
    {
      memberId: 'mem-2',
      fullName: 'Ing. Carlos Vega',
      degree: 'Ing.',
      position: 'MEMBER',
      userId: null,
    },
  ],
};

function setup(
  options: {
    minutes?: Minutes | null;
    executionStatus?: string;
    committee?: MinutesCommitteeInForce | null;
    evidences?: readonly SessionEvidenceImageMetadata[];
    transitionSaved?: boolean;
  } = {},
) {
  const minutesRepository = mock<MinutesRepository>();
  const contributionRepository = mock<MinutesContributionRepository>();
  const sourceReader = mock<MinutesSourceReader>();
  const templateReader = mock<MinutesTemplateReader>();
  const committeeReader = mock<MinutesCommitteeReader>();
  const sessionEvidenceReader = mock<Pick<SessionEvidenceReader, 'listImages'>>();
  const minutesEvidenceRepository = mock<Pick<MinutesEvidenceRepository, 'insertMany'>>();
  const permissionChecker = mock<MinutesPermissionChecker>();
  const auditLogger = mock<AuditLogger>();
  const unitOfWork: UnitOfWork = { run: vi.fn(async (work) => await work()) };

  minutesRepository.findById.mockResolvedValue(
    options.minutes === undefined ? buildMinutes() : options.minutes,
  );
  minutesRepository.transition.mockResolvedValue(options.transitionSaved ?? true);
  contributionRepository.listByMinutesId.mockResolvedValue([]);
  sourceReader.read.mockResolvedValue(buildSource(options.executionStatus ?? 'IN_PROGRESS'));
  templateReader.findVersionSummary.mockResolvedValue(TEMPLATE);
  committeeReader.findInForce.mockResolvedValue(
    options.committee === undefined ? COMMITTEE : options.committee,
  );
  sessionEvidenceReader.listImages.mockResolvedValue(options.evidences ?? []);
  minutesEvidenceRepository.insertMany.mockResolvedValue();

  let seq = 0;
  const useCase = new SubmitMinutesForReviewUseCase({
    minutesRepository,
    contributionRepository,
    sourceReader,
    templateReader,
    committeeReader,
    sessionEvidenceReader,
    minutesEvidenceRepository,
    permissionChecker,
    unitOfWork,
    auditLogger,
    idGenerator: () => `link-${++seq}`,
    clock: () => NOW,
  });

  return {
    useCase,
    minutesRepository,
    committeeReader,
    sessionEvidenceReader,
    minutesEvidenceRepository,
    permissionChecker,
    auditLogger,
  };
}

const command = {
  actorId: 'user-2',
  ip: '127.0.0.1',
  minutesId: 'min-1',
  expectedUpdatedAt: CREATED,
};

describe('SubmitMinutesForReviewUseCase', () => {
  it('snapshots the committee in force on the session date and audits the transition', async () => {
    const { useCase, minutesRepository, committeeReader, permissionChecker, auditLogger } = setup({
      minutes: buildMinutes('DRAFT', 'Corregir punto 1'),
    });

    const dto = await useCase.execute(command);

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'user-2',
      permission: 'acta.enviar_revision',
      scope: 'GLOBAL',
    });
    expect(committeeReader.findInForce).toHaveBeenCalledWith('prog-1', SESSION_DATE);
    expect(minutesRepository.transition).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'min-1',
        status: 'IN_REVIEW',
        returnComment: null,
        updatedAt: NOW,
      }),
      {
        expectedStatus: 'DRAFT',
        expectedUpdatedAt: CREATED,
        updatedBy: 'user-2',
      },
    );
    expect(auditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'STATE_CHANGE',
        entity: 'Minutes',
        entityId: 'min-1',
        actor: 'user-2',
        ip: '127.0.0.1',
        before: {
          status: 'DRAFT',
          returnComment: 'Corregir punto 1',
          signers: [],
          evidenceCount: 0,
        },
        after: {
          status: 'IN_REVIEW',
          signers: [
            { fullName: 'Dra. Ana Paredes', position: 'PRESIDENT' },
            { fullName: 'Ing. Carlos Vega', position: 'MEMBER' },
          ],
          evidenceCount: 0,
          omittedEvidenceCount: 0,
        },
      }),
    );
    expect(dto.status).toBe('IN_REVIEW');
  });

  it('denies execution without touching the repository when permission is missing', async () => {
    const { useCase, permissionChecker, minutesRepository, auditLogger } = setup();
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(ForbiddenError);
    expect(minutesRepository.findById).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('throws MinutesIdNotFoundError when the minutes does not exist', async () => {
    const { useCase, auditLogger } = setup({ minutes: null });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesIdNotFoundError);
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('rejects when the minutes is not in DRAFT status', async () => {
    const { useCase, minutesRepository, auditLogger } = setup({
      minutes: buildMinutes('IN_REVIEW'),
    });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesNotDraftError);
    expect(minutesRepository.transition).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('rejects when there is no committee in force or it has no members', async () => {
    const { useCase: noCommittee, minutesRepository, auditLogger } = setup({ committee: null });
    await expect(noCommittee.execute(command)).rejects.toBeInstanceOf(
      MinutesCommitteeNotInForceError,
    );
    expect(minutesRepository.transition).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();

    const { useCase: emptyMembers } = setup({
      committee: { committeeId: 'comm-empty', members: [] },
    });
    await expect(emptyMembers.execute(command)).rejects.toBeInstanceOf(
      MinutesCommitteeNotInForceError,
    );
  });

  it.each(['CLOSED', 'VOIDED'])(
    'rejects when an execution of the session is %s',
    async (executionStatus) => {
      const { useCase, minutesRepository, auditLogger } = setup({ executionStatus });

      await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesExecutionClosedError);
      expect(minutesRepository.transition).not.toHaveBeenCalled();
      expect(auditLogger.log).not.toHaveBeenCalled();
    },
  );

  it('throws MinutesStaleError without auditing when conditional transition returns false', async () => {
    const { useCase, minutesEvidenceRepository, auditLogger } = setup({ transitionSaved: false });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesStaleError);
    expect(minutesEvidenceRepository.insertMany).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('freezes the image evidences in the review snapshot with the signers (CA1, CA5)', async () => {
    const evidences: SessionEvidenceImageMetadata[] = [
      {
        id: 'ev-1',
        kind: 'PHOTO',
        description: 'Foto de la reunión',
        fileName: 'foto.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 2048,
        sha256: 'a'.repeat(64),
        createdAt: new Date('2026-12-10T10:00:00.000Z'),
      },
      {
        id: 'ev-heavy',
        kind: 'SCREENSHOT',
        description: 'Captura pesada',
        fileName: 'pesada.png',
        mimeType: 'image/png',
        sizeBytes: 5 * 1024 * 1024,
        sha256: 'b'.repeat(64),
        createdAt: new Date('2026-12-10T10:05:00.000Z'),
      },
    ];
    const { useCase, minutesRepository, minutesEvidenceRepository, auditLogger } = setup({
      evidences,
    });

    await useCase.execute(command);

    const submitted = minutesRepository.transition.mock.calls[0]?.[0];
    expect(submitted?.reviewSnapshot?.evidences).toEqual([
      {
        evidenceId: 'ev-1',
        order: 1,
        kind: 'PHOTO',
        description: 'Foto de la reunión',
        fileName: 'foto.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 2048,
        sha256: 'a'.repeat(64),
      },
    ]);
    expect(submitted?.reviewSnapshot?.omittedEvidenceCount).toBe(1);
    expect(minutesEvidenceRepository.insertMany).toHaveBeenCalledWith([
      { id: 'link-1', minutesId: 'min-1', evidenceId: 'ev-1', order: 1 },
    ]);
    expect(auditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        after: expect.objectContaining({ evidenceCount: 1, omittedEvidenceCount: 1 }),
      }),
    );
  });

  it('freezes the current session evidences for a correction minutes (CA8)', async () => {
    const evidences: SessionEvidenceImageMetadata[] = [
      {
        id: 'ev-corr',
        kind: 'SCREENSHOT',
        description: 'Captura nueva',
        fileName: 'nueva.png',
        mimeType: 'image/png',
        sizeBytes: 1024,
        sha256: 'c'.repeat(64),
        createdAt: new Date('2026-12-10T11:00:00.000Z'),
      },
    ];
    const { useCase, minutesRepository, minutesEvidenceRepository } = setup({
      minutes: buildMinutes('DRAFT', null, 'min-orig'),
      evidences,
    });

    await useCase.execute(command);

    const submitted = minutesRepository.transition.mock.calls[0]?.[0];
    expect(submitted?.reviewSnapshot?.evidences).toHaveLength(1);
    expect(submitted?.reviewSnapshot?.evidences?.[0]?.evidenceId).toBe('ev-corr');
    expect(minutesEvidenceRepository.insertMany).toHaveBeenCalledWith([
      { id: 'link-1', minutesId: 'min-1', evidenceId: 'ev-corr', order: 1 },
    ]);
  });

  it('propagates reader errors without transitioning or auditing', async () => {
    const { useCase, sessionEvidenceReader, minutesRepository, auditLogger } = setup();
    sessionEvidenceReader.listImages.mockRejectedValueOnce(new Error('DB read error'));

    await expect(useCase.execute(command)).rejects.toThrow('DB read error');
    expect(minutesRepository.transition).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });
});
