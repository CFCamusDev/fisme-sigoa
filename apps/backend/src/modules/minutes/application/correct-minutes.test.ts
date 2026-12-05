import { describe, expect, it, vi } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError, ValidationError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { Minutes, type MinutesStatus } from '../domain/entities/minutes.js';
import { MinutesContribution } from '../domain/entities/minutes-contribution.js';
import {
  MinutesCorrectionInProgressError,
  MinutesExecutionClosedError,
  MinutesIdNotFoundError,
  MinutesNotSignedError,
} from '../domain/errors/index.js';
import type {
  MinutesCatalogReader,
  MinutesContributionRepository,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesSource,
  MinutesSourceReader,
  MinutesTemplateReader,
} from '../domain/ports/index.js';
import { CorrectMinutesUseCase } from './correct-minutes.js';

const CREATED = new Date('2026-12-10T10:00:00.000Z');
const NOW = new Date('2026-12-20T09:00:00.000Z');
const TEMPLATE = { id: 'tv-1', number: 2, templateCode: 'ACTA', templateName: 'Acta de sesión' };

function buildMinutes(status: MinutesStatus = 'SIGNED'): Minutes {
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
        convenedBy: 'Presidente del Comité',
      },
      agenda: [{ number: 1, item: 'Revisión de resultados' }],
      attendees: [],
      results: [],
    },
    reviewSnapshot: null,
    returnComment: null,
    signature: null,
    correctedMinutesId: null,
    correctionReason: null,
    replacedByMinutesId: null,
    createdBy: 'user-1',
    createdAt: CREATED,
    updatedAt: CREATED,
  });
}

function buildContribution(id: string, order: number): MinutesContribution {
  return MinutesContribution.create({
    id,
    minutesId: 'min-1',
    kind: 'OE',
    code: 'OEP1',
    heading: `Aporte ${order}`,
    text: `Texto ${order}`,
    order,
    createdBy: 'user-1',
    createdAt: CREATED,
  });
}

function buildSource(executionStatus = 'IN_PROGRESS'): MinutesSource {
  return {
    sessionId: 'sess-1',
    session: { sessionDate: new Date('2026-12-10T00:00:00.000Z') },
    executions: [{ programId: 'prog-1', programCode: 'EPIS', status: executionStatus }],
  } as unknown as MinutesSource;
}

function setup(options: { minutes?: Minutes | null; executionStatus?: string } = {}) {
  const minutesRepository = mock<MinutesRepository>();
  const contributionRepository = mock<MinutesContributionRepository>();
  const sourceReader = mock<MinutesSourceReader>();
  const templateReader = mock<MinutesTemplateReader>();
  const catalogReader = mock<MinutesCatalogReader>();
  const permissionChecker = mock<MinutesPermissionChecker>();
  const auditLogger = mock<AuditLogger>();
  const unitOfWork: UnitOfWork = { run: vi.fn(async (work) => await work()) };

  minutesRepository.findById.mockResolvedValue(
    options.minutes === undefined ? buildMinutes() : options.minutes,
  );
  minutesRepository.allocateSequence.mockResolvedValue(2);
  contributionRepository.listByMinutesId.mockResolvedValue([
    buildContribution('c-1', 1),
    buildContribution('c-2', 2),
  ]);
  sourceReader.read.mockResolvedValue(buildSource(options.executionStatus ?? 'IN_PROGRESS'));
  templateReader.findVersionSummary.mockResolvedValue(TEMPLATE);
  catalogReader.listTargets.mockResolvedValue([]);

  let counter = 0;
  const useCase = new CorrectMinutesUseCase({
    submitBlockersResolver: { resolve: async () => [] },
    minutesRepository,
    contributionRepository,
    sourceReader,
    templateReader,
    catalogReader,
    permissionChecker,
    unitOfWork,
    auditLogger,
    idGenerator: () => `id-${++counter}`,
    clock: () => NOW,
  });

  return {
    useCase,
    minutesRepository,
    contributionRepository,
    permissionChecker,
    auditLogger,
    unitOfWork,
  };
}

const command = {
  actorId: 'user-pres',
  ip: '127.0.0.1',
  minutesId: 'min-1',
  reason: 'Error en la fecha de la sesión',
};

describe('CorrectMinutesUseCase', () => {
  it('creates the correction in draft copying content and contributions and audits it', async () => {
    const { useCase, minutesRepository, contributionRepository, permissionChecker, auditLogger } =
      setup();

    const dto = await useCase.execute(command);

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'user-pres',
      permission: 'acta.anular',
      scope: 'GLOBAL',
    });
    expect(minutesRepository.allocateSequence).toHaveBeenCalledWith('prog-1', 2026);
    const created = minutesRepository.create.mock.calls[0]![0];
    expect(created.status).toBe('DRAFT');
    expect(created.id).toBe('id-1');
    expect(created.number).toBe('AM-EPIS-02/2026');
    expect(created.correctedMinutesId).toBe('min-1');
    expect(created.correctionReason).toBe('Error en la fecha de la sesión');
    const copied = contributionRepository.createMany.mock.calls[0]![0];
    expect(copied.map((c) => c.id)).toEqual(['id-2', 'id-3']);
    expect(copied.every((c) => c.minutesId === 'id-1')).toBe(true);
    expect(copied.map((c) => c.heading)).toEqual(['Aporte 1', 'Aporte 2']);
    expect(dto.status).toBe('DRAFT');
    expect(dto.correctedMinutesId).toBe('min-1');
    expect(dto.correctionReason).toBe('Error en la fecha de la sesión');
    expect(dto.contributions).toHaveLength(2);
    expect(auditLogger.log).toHaveBeenCalledWith({
      action: 'CREATE',
      entity: 'Minutes',
      entityId: 'id-1',
      actor: 'user-pres',
      ip: '127.0.0.1',
      before: null,
      after: {
        id: 'id-1',
        sessionId: 'sess-1',
        number: 'AM-EPIS-02/2026',
        status: 'DRAFT',
        correctedMinutesId: 'min-1',
        correctionReason: 'Error en la fecha de la sesión',
        contributions: 2,
      },
    });
  });

  it('runs everything in one transaction', async () => {
    const { useCase, unitOfWork } = setup();

    await useCase.execute(command);

    expect(unitOfWork.run).toHaveBeenCalledTimes(1);
  });

  it('rejects a denied permission before reading anything', async () => {
    const { useCase, permissionChecker, minutesRepository, unitOfWork } = setup();
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(ForbiddenError);

    expect(unitOfWork.run).not.toHaveBeenCalled();
    expect(minutesRepository.findById).not.toHaveBeenCalled();
  });

  it('rejects unknown minutes', async () => {
    const { useCase, minutesRepository } = setup({ minutes: null });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesIdNotFoundError);

    expect(minutesRepository.create).not.toHaveBeenCalled();
  });

  it.each<MinutesStatus>(['DRAFT', 'IN_REVIEW', 'VOIDED'])(
    'rejects correcting minutes in %s status without persisting',
    async (status) => {
      const { useCase, minutesRepository, auditLogger } = setup({ minutes: buildMinutes(status) });

      await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesNotSignedError);

      expect(minutesRepository.create).not.toHaveBeenCalled();
      expect(auditLogger.log).not.toHaveBeenCalled();
    },
  );

  it.each(['CLOSED', 'VOIDED'])('rejects correcting when an execution is %s', async (status) => {
    const { useCase, minutesRepository } = setup({ executionStatus: status });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesExecutionClosedError);

    expect(minutesRepository.allocateSequence).not.toHaveBeenCalled();
    expect(minutesRepository.create).not.toHaveBeenCalled();
  });

  it('rejects a blank reason without creating anything or auditing', async () => {
    const { useCase, minutesRepository, auditLogger } = setup();

    await expect(useCase.execute({ ...command, reason: '   ' })).rejects.toBeInstanceOf(
      ValidationError,
    );

    expect(minutesRepository.create).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('propagates the live correction conflict without copying contributions or auditing', async () => {
    const { useCase, minutesRepository, contributionRepository, auditLogger } = setup();
    minutesRepository.create.mockRejectedValue(new MinutesCorrectionInProgressError());

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesCorrectionInProgressError);

    expect(contributionRepository.createMany).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });
});
