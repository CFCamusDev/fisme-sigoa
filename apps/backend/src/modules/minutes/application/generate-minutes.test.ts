import { describe, expect, it, vi } from 'vitest';
import { mock } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  MinutesAlreadyExistsError,
  MinutesExecutionClosedError,
  MinutesProgramMismatchError,
  MinutesSessionNotFoundError,
  MinutesSurveysNotClosedError,
  MinutesTemplateNotPublishedError,
} from '../domain/errors/index.js';
import type {
  MinutesCatalogReader,
  MinutesContributionRepository,
  MinutesPermissionChecker,
  MinutesRepository,
  MinutesSource,
  MinutesSourceReader,
  MinutesTemplateReader,
  MinutesTemplateVersionSummary,
} from '../domain/ports/index.js';
import { GenerateMinutesUseCase } from './generate-minutes.js';

const NOW = new Date('2026-12-11T10:00:00.000Z');
const TEMPLATE: MinutesTemplateVersionSummary = {
  id: 'tv-2',
  number: 2,
  templateCode: 'ACTA',
  templateName: 'Acta de sesión',
};

function buildSource(overrides: Partial<MinutesSource> = {}): MinutesSource {
  return {
    sessionId: 'sess-1',
    session: {
      sessionDate: new Date('2026-12-10T00:00:00.000Z'),
      startTime: '10:00',
      modality: 'IN_PERSON',
      meetingUrl: null,
      recordingUrl: null,
      convenedBy: 'Persona Convocante',
    },
    executions: [
      {
        programId: 'prog-1',
        programCode: 'EPIS',
        processType: 'P613',
        name: 'Revisión OE 2026',
        status: 'IN_PROGRESS',
      },
    ],
    attendees: [{ name: 'Ana Prueba', role: null }],
    surveys: [
      {
        surveyId: 'sv-1',
        title: 'Encuesta de OE',
        status: 'CLOSED',
        result: {
          totalRespondents: 4,
          items: [],
          openAnswers: [
            {
              questionId: 'oq-1',
              sectionTitle: 'Abiertas',
              questionText: '¿Qué mejorarías?',
              answers: ['Más prácticas'],
            },
          ],
        },
      },
    ],
    ...overrides,
  };
}

function setup(
  options: { source?: MinutesSource | null; template?: MinutesTemplateVersionSummary | null } = {},
) {
  const sourceReader = mock<MinutesSourceReader>();
  const templateReader = mock<MinutesTemplateReader>();
  const catalogReader = mock<MinutesCatalogReader>();
  catalogReader.listTargets.mockResolvedValue([
    { kind: 'OE', code: 'OEP1', title: 'Formar profesionales' },
  ]);
  const minutesRepository = mock<MinutesRepository>();
  const contributionRepository = mock<MinutesContributionRepository>();
  const permissionChecker = mock<MinutesPermissionChecker>();
  const auditLogger = mock<AuditLogger>();
  const unitOfWork: UnitOfWork = { run: vi.fn(async (work) => await work()) };
  sourceReader.read.mockResolvedValue(
    options.source === undefined ? buildSource() : options.source,
  );
  templateReader.findPublishedByCode.mockResolvedValue(
    options.template === undefined ? TEMPLATE : options.template,
  );
  minutesRepository.allocateSequence.mockResolvedValue(1);
  let counter = 0;
  const useCase = new GenerateMinutesUseCase({
    submitBlockersResolver: { resolve: async () => [] },
    sourceReader,
    templateReader,
    catalogReader,
    minutesRepository,
    contributionRepository,
    permissionChecker,
    unitOfWork,
    auditLogger,
    idGenerator: () => `id-${(counter += 1)}`,
    clock: () => NOW,
  });
  return {
    useCase,
    sourceReader,
    templateReader,
    minutesRepository,
    contributionRepository,
    permissionChecker,
    auditLogger,
    unitOfWork,
  };
}

const command = { actorId: 'user-1', ip: '127.0.0.1', sessionId: 'sess-1' };

describe('GenerateMinutesUseCase', () => {
  it('creates a draft with the next correlative number and audits it', async () => {
    const { useCase, minutesRepository, contributionRepository, auditLogger, permissionChecker } =
      setup();

    const dto = await useCase.execute(command);

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'user-1',
      permission: 'acta.editar',
      scope: 'GLOBAL',
    });
    expect(minutesRepository.allocateSequence).toHaveBeenCalledWith('prog-1', 2026);
    expect(dto).toMatchObject({
      sessionId: 'sess-1',
      number: 'AM-EPIS-01/2026',
      year: 2026,
      sequence: 1,
      status: 'DRAFT',
      templateVersion: TEMPLATE,
      correctedMinutesId: null,
      correctionReason: null,
      replacedByMinutesId: null,
      createdById: 'user-1',
      createdAt: NOW.toISOString(),
      updatedAt: NOW.toISOString(),
      contributionTargets: [{ kind: 'OE', code: 'OEP1', title: 'Formar profesionales' }],
    });
    expect(dto.content.attendees).toEqual([{ number: 1, name: 'Ana Prueba', role: null }]);
    expect(dto.content.agenda.map((point) => point.item)).toEqual([
      'Proceso: Revisión OE 2026 (6.1.3 Revisar OE (cada 3 años))',
      'Resultados de la encuesta: Encuesta de OE',
    ]);
    expect(dto.contributions).toEqual([
      expect.objectContaining({ kind: 'OPEN_QUESTION', heading: '¿Qué mejorarías?', order: 1 }),
    ]);
    expect(minutesRepository.create).toHaveBeenCalledTimes(1);
    expect(contributionRepository.createMany).toHaveBeenCalledTimes(1);
    expect(auditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'CREATE',
        entity: 'Minutes',
        entityId: dto.id,
        actor: 'user-1',
        before: null,
        after: expect.objectContaining({ number: 'AM-EPIS-01/2026', status: 'DRAFT' }),
      }),
    );
  });

  it('creates a draft with no contributions for an incomplete but valid session', async () => {
    const base = buildSource();
    const { useCase } = setup({
      source: {
        ...base,
        attendees: [],
        surveys: [
          { ...base.surveys[0]!, result: { totalRespondents: 0, items: [], openAnswers: [] } },
        ],
      },
    });

    const dto = await useCase.execute(command);

    expect(dto.contributions).toEqual([]);
    expect(dto.content.attendees).toEqual([]);
  });

  it('denies the action without touching anything when the permission is missing', async () => {
    const { useCase, permissionChecker, sourceReader, minutesRepository, auditLogger, unitOfWork } =
      setup();
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(ForbiddenError);

    expect(unitOfWork.run).not.toHaveBeenCalled();
    expect(sourceReader.read).not.toHaveBeenCalled();
    expect(minutesRepository.allocateSequence).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('rejects an unknown session', async () => {
    const { useCase, minutesRepository } = setup({ source: null });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesSessionNotFoundError);
    expect(minutesRepository.allocateSequence).not.toHaveBeenCalled();
  });

  it('rejects a session without surveys', async () => {
    const { useCase, minutesRepository } = setup({ source: buildSource({ surveys: [] }) });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesSurveysNotClosedError);
    expect(minutesRepository.allocateSequence).not.toHaveBeenCalled();
  });

  it('rejects a session with an open survey', async () => {
    const base = buildSource();
    const { useCase } = setup({
      source: { ...base, surveys: [{ ...base.surveys[0]!, status: 'PUBLISHED' }] },
    });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesSurveysNotClosedError);
  });

  it('rejects a closed survey without a stored result', async () => {
    const base = buildSource();
    const { useCase } = setup({
      source: { ...base, surveys: [{ ...base.surveys[0]!, result: null }] },
    });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesSurveysNotClosedError);
  });

  it('rejects when the ACTA template has no published version', async () => {
    const { useCase, minutesRepository } = setup({ template: null });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesTemplateNotPublishedError);
    expect(minutesRepository.allocateSequence).not.toHaveBeenCalled();
  });

  it('rejects a session with a closed process', async () => {
    const base = buildSource();
    const { useCase } = setup({
      source: { ...base, executions: [{ ...base.executions[0]!, status: 'CLOSED' }] },
    });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesExecutionClosedError);
  });

  it('rejects processes from different programs', async () => {
    const base = buildSource();
    const { useCase } = setup({
      source: {
        ...base,
        executions: [base.executions[0]!, { ...base.executions[0]!, programId: 'prog-2' }],
      },
    });

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesProgramMismatchError);
  });

  it('propagates the already-exists error without persisting contributions or auditing', async () => {
    const { useCase, minutesRepository, contributionRepository, auditLogger } = setup();
    minutesRepository.create.mockRejectedValue(new MinutesAlreadyExistsError('sess-1'));

    await expect(useCase.execute(command)).rejects.toBeInstanceOf(MinutesAlreadyExistsError);

    expect(contributionRepository.createMany).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
  });

  it('runs the whole generation inside a single transaction', async () => {
    const { useCase, unitOfWork } = setup();

    await useCase.execute(command);

    expect(unitOfWork.run).toHaveBeenCalledTimes(1);
  });
});
