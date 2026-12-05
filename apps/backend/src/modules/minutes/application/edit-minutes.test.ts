import { describe, expect, it, vi } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { MinutesContribution } from '../domain/entities/minutes-contribution.js';
import { Minutes } from '../domain/entities/minutes.js';
import {
  InvalidMinutesDataError,
  MinutesExecutionClosedError,
  MinutesIdNotFoundError,
  MinutesNotEditableError,
  MinutesStaleError,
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
import { EditMinutesUseCase } from './edit-minutes.js';

const CREATED = new Date('2026-12-10T10:00:00.000Z');
const NOW = new Date('2026-12-12T09:00:00.000Z');
const TEMPLATE = { id: 'tv-1', number: 2, templateCode: 'ACTA', templateName: 'Acta de sesión' };

function buildMinutes(status: 'DRAFT' | 'SIGNED' = 'DRAFT'): Minutes {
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
      agenda: [{ number: 1, item: 'Original' }],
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

const OPEN_QUESTION = MinutesContribution.create({
  id: 'c-1',
  minutesId: 'min-1',
  kind: 'OPEN_QUESTION',
  code: null,
  heading: '¿Qué mejorarías?',
  text: '1. Más prácticas',
  order: 1,
  createdBy: 'user-1',
  createdAt: CREATED,
});

function buildSource(executionStatus: string): MinutesSource {
  return {
    sessionId: 'sess-1',
    executions: [{ status: executionStatus }],
  } as unknown as MinutesSource;
}

function setup(
  options: { minutes?: Minutes | null; executionStatus?: string; saved?: boolean } = {},
) {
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
  minutesRepository.updateDraft.mockResolvedValue(options.saved ?? true);
  contributionRepository.listByMinutesId.mockResolvedValue([OPEN_QUESTION]);
  sourceReader.read.mockResolvedValue(buildSource(options.executionStatus ?? 'IN_PROGRESS'));
  templateReader.findVersionSummary.mockResolvedValue(TEMPLATE);
  catalogReader.listTargets.mockResolvedValue([
    { kind: 'OE', code: 'OEP1', title: 'Formar profesionales' },
  ]);
  let counter = 0;
  const useCase = new EditMinutesUseCase({
    submitBlockersResolver: { resolve: async () => [] },
    minutesRepository,
    contributionRepository,
    sourceReader,
    templateReader,
    catalogReader,
    permissionChecker,
    unitOfWork,
    auditLogger,
    idGenerator: () => `new-${(counter += 1)}`,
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
  actorId: 'user-2',
  ip: '127.0.0.1',
  minutesId: 'min-1',
  expectedUpdatedAt: CREATED,
  agenda: ['Nuevo punto'],
  contributions: [
    { kind: 'OE' as const, code: 'OEP1', text: 'Aporte al OE' },
    { id: 'c-1', text: 'Texto corregido' },
  ],
};

describe('EditMinutesUseCase', () => {
  it('replaces agenda and contributions and audits the change', async () => {
    const { useCase, minutesRepository, contributionRepository, auditLogger, permissionChecker } =
      setup();

    const dto = await useCase.execute(command);

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'user-2',
      permission: 'acta.editar',
      scope: 'GLOBAL',
    });
    expect(minutesRepository.updateDraft).toHaveBeenCalledWith(expect.any(Minutes), {
      expectedUpdatedAt: CREATED,
      updatedBy: 'user-2',
    });
    expect(contributionRepository.replaceAll).toHaveBeenCalledWith(
      'min-1',
      expect.arrayContaining([expect.any(MinutesContribution)]),
      'user-2',
    );
    expect(dto.content.agenda).toEqual([{ number: 1, item: 'Nuevo punto' }]);
    expect(dto.contributions.map((c) => [c.order, c.kind, c.code, c.text])).toEqual([
      [1, 'OE', 'OEP1', 'Aporte al OE'],
      [2, 'OPEN_QUESTION', null, 'Texto corregido'],
    ]);
    expect(dto.updatedAt).toBe(NOW.toISOString());
    expect(dto.contributionTargets).toHaveLength(1);
    expect(auditLogger.log).toHaveBeenCalledWith({
      action: 'UPDATE',
      entity: 'Minutes',
      entityId: 'min-1',
      actor: 'user-2',
      ip: '127.0.0.1',
      before: {
        agenda: ['Original'],
        contributions: [{ id: 'c-1', kind: 'OPEN_QUESTION', code: null, text: '1. Más prácticas' }],
      },
      after: {
        agenda: ['Nuevo punto'],
        contributions: [
          { id: 'new-1', kind: 'OE', code: 'OEP1', text: 'Aporte al OE' },
          { id: 'c-1', kind: 'OPEN_QUESTION', code: null, text: 'Texto corregido' },
        ],
      },
    });
  });

  it('accepts an empty agenda and no new contributions (incomplete but valid)', async () => {
    const { useCase } = setup();

    const dto = await useCase.execute({
      ...command,
      agenda: [],
      contributions: [{ id: 'c-1', text: '' }],
    });

    expect(dto.content.agenda).toEqual([]);
    expect(dto.contributions).toHaveLength(1);
  });

  it('denies the action without touching anything when the permission is missing', async () => {
    const { useCase, permissionChecker, minutesRepository, auditLogger, unitOfWork } = setup();
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(ForbiddenError);

    expect(unitOfWork.run).not.toHaveBeenCalled();
    expect(minutesRepository.findById).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('fails with not found when the minutes does not exist', async () => {
    const { useCase, minutesRepository } = setup({ minutes: null });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesIdNotFoundError);
    expect(minutesRepository.updateDraft).not.toHaveBeenCalled();
  });

  it('rejects a minutes that is not a draft without saving or auditing', async () => {
    const { useCase, minutesRepository, auditLogger } = setup({ minutes: buildMinutes('SIGNED') });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesNotEditableError);
    expect(minutesRepository.updateDraft).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it.each(['CLOSED', 'VOIDED'])('rejects editing when an execution is %s', async (status) => {
    const { useCase, minutesRepository } = setup({ executionStatus: status });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesExecutionClosedError);
    expect(minutesRepository.updateDraft).not.toHaveBeenCalled();
  });

  it('fails with a stale error and neither replaces contributions nor audits when another edit won', async () => {
    const { useCase, contributionRepository, auditLogger } = setup({ saved: false });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesStaleError);
    expect(contributionRepository.replaceAll).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('rejects a code outside the catalog before saving', async () => {
    const { useCase, minutesRepository } = setup();

    await expect(
      useCase.execute({
        ...command,
        contributions: [
          { id: 'c-1', text: '' },
          { kind: 'AG', code: 'AG-C99', text: '' },
        ],
      }),
    ).rejects.toBeInstanceOf(InvalidMinutesDataError);
    expect(minutesRepository.updateDraft).not.toHaveBeenCalled();
  });
});
