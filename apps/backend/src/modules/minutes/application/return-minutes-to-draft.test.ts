import { describe, expect, it, vi } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { Minutes, type MinutesStatus } from '../domain/entities/minutes.js';
import {
  MinutesExecutionClosedError,
  MinutesIdNotFoundError,
  MinutesNotInReviewError,
  MinutesStaleError,
} from '../domain/errors/index.js';
import type {
  MinutesContributionRepository,
  MinutesEvidenceRepository,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesSource,
  MinutesSourceReader,
  MinutesTemplateReader,
} from '../domain/ports/index.js';
import { ReturnMinutesToDraftUseCase } from './return-minutes-to-draft.js';

const CREATED = new Date('2026-12-10T10:00:00.000Z');
const SUBMITTED_AT = new Date('2026-12-11T10:00:00.000Z');
const NOW = new Date('2026-12-12T09:00:00.000Z');
const TEMPLATE = { id: 'tv-1', number: 2, templateCode: 'ACTA', templateName: 'Acta de sesión' };

function buildMinutes(status: MinutesStatus = 'IN_REVIEW'): Minutes {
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
    reviewSnapshot:
      status === 'IN_REVIEW'
        ? {
            frozenAt: SUBMITTED_AT.toISOString(),
            committeeId: 'comm-2026',
            signers: [
              {
                memberId: 'mem-1',
                fullName: 'Dra. Ana Paredes',
                degree: 'Dra.',
                position: 'PRESIDENT',
                userId: null,
              },
            ],
            results: [],
          }
        : null,
    returnComment: null,
    signature: null,
    correctedMinutesId: null,
    correctionReason: null,
    replacedByMinutesId: null,
    createdBy: 'user-1',
    createdAt: CREATED,
    updatedAt: SUBMITTED_AT,
  });
}

function buildSource(executionStatus = 'IN_PROGRESS'): MinutesSource {
  return {
    sessionId: 'sess-1',
    executions: [{ status: executionStatus }],
  } as unknown as MinutesSource;
}

function setup(
  options: {
    minutes?: Minutes | null;
    executionStatus?: string;
    transitionSaved?: boolean;
  } = {},
) {
  const minutesRepository = mock<MinutesRepository>();
  const contributionRepository = mock<MinutesContributionRepository>();
  const minutesEvidenceRepository = mock<Pick<MinutesEvidenceRepository, 'deleteByMinutesId'>>();
  const sourceReader = mock<MinutesSourceReader>();
  const templateReader = mock<MinutesTemplateReader>();
  const permissionChecker = mock<MinutesPermissionChecker>();
  const auditLogger = mock<AuditLogger>();
  const unitOfWork: UnitOfWork = { run: vi.fn(async (work) => await work()) };

  minutesRepository.findById.mockResolvedValue(
    options.minutes === undefined ? buildMinutes() : options.minutes,
  );
  minutesRepository.transition.mockResolvedValue(options.transitionSaved ?? true);
  contributionRepository.listByMinutesId.mockResolvedValue([]);
  minutesEvidenceRepository.deleteByMinutesId.mockResolvedValue();
  sourceReader.read.mockResolvedValue(buildSource(options.executionStatus ?? 'IN_PROGRESS'));
  templateReader.findVersionSummary.mockResolvedValue(TEMPLATE);

  const useCase = new ReturnMinutesToDraftUseCase({
    submitBlockersResolver: { resolve: async () => [] },
    minutesRepository,
    contributionRepository,
    minutesEvidenceRepository,
    sourceReader,
    templateReader,
    permissionChecker,
    unitOfWork,
    auditLogger,
    clock: () => NOW,
  });

  return {
    useCase,
    minutesRepository,
    minutesEvidenceRepository,
    permissionChecker,
    auditLogger,
  };
}

const command = {
  actorId: 'user-2',
  ip: '127.0.0.1',
  minutesId: 'min-1',
  expectedUpdatedAt: SUBMITTED_AT,
  comment: '  Revisar el acuerdo 2  ',
};

describe('ReturnMinutesToDraftUseCase', () => {
  it('returns the minutes to draft keeping the comment and audits the transition', async () => {
    const { useCase, minutesRepository, permissionChecker, auditLogger } = setup();

    const dto = await useCase.execute(command);

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'user-2',
      permission: 'acta.editar',
      scope: 'GLOBAL',
    });
    expect(minutesRepository.transition).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'min-1',
        status: 'DRAFT',
        reviewSnapshot: null,
        returnComment: 'Revisar el acuerdo 2',
        updatedAt: NOW,
      }),
      {
        expectedStatus: 'IN_REVIEW',
        expectedUpdatedAt: SUBMITTED_AT,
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
          status: 'IN_REVIEW',
          signers: [{ fullName: 'Dra. Ana Paredes', position: 'PRESIDENT' }],
        },
        after: {
          status: 'DRAFT',
          returnComment: 'Revisar el acuerdo 2',
          signers: [],
        },
      }),
    );
    expect(dto.status).toBe('DRAFT');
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

  it('rejects when the minutes is not in IN_REVIEW status', async () => {
    const { useCase, minutesRepository, auditLogger } = setup({
      minutes: buildMinutes('DRAFT'),
    });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesNotInReviewError);
    expect(minutesRepository.transition).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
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

  it('releases the frozen evidences when the snapshot is discarded (INC-2)', async () => {
    const { useCase, minutesEvidenceRepository } = setup();

    await useCase.execute(command);

    expect(minutesEvidenceRepository.deleteByMinutesId).toHaveBeenCalledWith('min-1');
  });

  it('throws MinutesStaleError without auditing when conditional transition returns false', async () => {
    const { useCase, minutesEvidenceRepository, auditLogger } = setup({ transitionSaved: false });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesStaleError);
    expect(minutesEvidenceRepository.deleteByMinutesId).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });
});
