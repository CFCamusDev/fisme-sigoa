import { mock } from 'vitest-mock-extended';
import { describe, expect, it } from 'vitest';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import {
  ImprovementAttributeNotFoundError,
  ImprovementObjectiveNotFoundError,
  ImprovementResponsibleNotFoundError,
  ImprovementSourceNotFoundError,
  InvalidImprovementActionError,
} from '../domain/errors/improvement-errors.js';
import type { ImprovementActionRepository } from '../domain/ports/improvement-action-repository.js';
import type { ImprovementPermissionChecker } from '../domain/ports/improvement-permission-checker.js';
import type { ImprovementReferenceReader } from '../domain/ports/improvement-reference-reader.js';
import type { ImprovementSourceReader } from '../domain/ports/improvement-source-reader.js';
import { RegisterImprovementActionUseCase } from './register-improvement-action.js';
import type { RegisterImprovementActionCommand } from './register-improvement-action.types.js';

const NOW = new Date('2027-03-10T15:00:00.000Z');

function setup() {
  const permissionChecker = mock<ImprovementPermissionChecker>();
  const sourceReader = mock<ImprovementSourceReader>();
  const referenceReader = mock<ImprovementReferenceReader>();
  const repository = mock<ImprovementActionRepository>();
  const auditLogger = new InMemoryAuditLogger();
  const unitOfWork: UnitOfWork = { run: (work) => work() };

  permissionChecker.assertAllowed.mockResolvedValue(undefined);
  sourceReader.findProgram.mockResolvedValue({ programId: 'program-1', programCode: 'EPIS' });
  referenceReader.findAttributeIds.mockImplementation(async (_program, ids) => [...ids]);
  referenceReader.findObjectiveIds.mockImplementation(async (_program, ids) => [...ids]);
  referenceReader.isResponsibleInForce.mockResolvedValue(true);
  repository.allocateSequence.mockResolvedValue(1);
  repository.create.mockResolvedValue(undefined);

  const useCase = new RegisterImprovementActionUseCase({
    permissionChecker,
    sourceReader,
    referenceReader,
    repository,
    unitOfWork,
    auditLogger,
    idGenerator: () => 'action-1',
    clock: () => NOW,
  });
  return { useCase, permissionChecker, sourceReader, referenceReader, repository, auditLogger };
}

const command: RegisterImprovementActionCommand = {
  source: { type: 'ATTRIBUTE_RESULT', attributeResultId: 'result-1' },
  name: 'Reforzar bases de datos',
  description: 'Actualizar el sílabo',
  attributeIds: ['ag-1', 'ag-2'],
  objectiveIds: ['oe-1'],
  deadline: new Date('2027-06-30T00:00:00.000Z'),
  resources: 'Laboratorio',
  goals: 'Llegar al 70 %',
  responsibleMemberId: 'member-1',
  actorId: 'user-1',
  ip: '10.0.0.9',
};

describe('RegisterImprovementActionUseCase (HU-064, T-064-14)', () => {
  it('registers the action with the next code of the year and audits CREATE (CA1, CA2)', async () => {
    const t = setup();
    t.repository.allocateSequence.mockResolvedValue(7);

    const result = await t.useCase.execute(command);

    expect(t.repository.allocateSequence).toHaveBeenCalledWith('program-1', 2027);
    expect(result).toMatchObject({
      id: 'action-1',
      code: 'AM-EPIS-07/2027',
      status: 'IDENTIFIED',
      sourceType: 'ATTRIBUTE_RESULT',
      attributeResultId: 'result-1',
      minutesId: null,
      attributeIds: ['ag-1', 'ag-2'],
      objectiveIds: ['oe-1'],
      deadline: '2027-06-30',
      resources: 'Laboratorio',
      goals: 'Llegar al 70 %',
      responsibleMemberId: 'member-1',
    });
    expect(t.repository.create).toHaveBeenCalledTimes(1);
    expect(t.auditLogger.events).toHaveLength(1);
    expect(t.auditLogger.events[0]).toMatchObject({
      action: 'CREATE',
      entity: 'ImprovementAction',
      entityId: 'action-1',
      actor: 'user-1',
      ip: '10.0.0.9',
      before: null,
      after: { code: 'AM-EPIS-07/2027' },
    });
  });

  it('checks the editar permission with GLOBAL scope before reading anything', async () => {
    const t = setup();
    t.permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('sin permiso'));

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(ForbiddenError);

    expect(t.permissionChecker.assertAllowed).toHaveBeenCalledWith(
      expect.objectContaining({ permission: 'accion_mejora.editar', scope: 'GLOBAL' }),
    );
    expect(t.sourceReader.findProgram).not.toHaveBeenCalled();
    expect(t.repository.allocateSequence).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it.each([
    [
      'the source does not exist',
      (t: ReturnType<typeof setup>) => t.sourceReader.findProgram.mockResolvedValue(null),
      ImprovementSourceNotFoundError,
    ],
    [
      'an attribute is outside the program',
      (t: ReturnType<typeof setup>) =>
        t.referenceReader.findAttributeIds.mockResolvedValue(['ag-1']),
      ImprovementAttributeNotFoundError,
    ],
    [
      'an objective is outside the program',
      (t: ReturnType<typeof setup>) => t.referenceReader.findObjectiveIds.mockResolvedValue([]),
      ImprovementObjectiveNotFoundError,
    ],
    [
      'the responsible is not in the committee in force',
      (t: ReturnType<typeof setup>) =>
        t.referenceReader.isResponsibleInForce.mockResolvedValue(false),
      ImprovementResponsibleNotFoundError,
    ],
  ])('stores nothing when %s', async (_label, arrange, errorType) => {
    const t = setup();
    arrange(t);

    await expect(t.useCase.execute(command)).rejects.toBeInstanceOf(errorType);

    expect(t.repository.allocateSequence).not.toHaveBeenCalled();
    expect(t.repository.create).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it('rejects repeated attributes through the entity without auditing', async () => {
    const t = setup();

    await expect(
      t.useCase.execute({ ...command, attributeIds: ['ag-1', 'ag-1'] }),
    ).rejects.toBeInstanceOf(InvalidImprovementActionError);

    expect(t.repository.create).not.toHaveBeenCalled();
    expect(t.auditLogger.events).toHaveLength(0);
  });

  it('does not audit when persisting fails, so nothing is half done', async () => {
    const t = setup();
    t.repository.create.mockRejectedValue(new Error('db down'));

    await expect(t.useCase.execute(command)).rejects.toThrow('db down');

    expect(t.auditLogger.events).toHaveLength(0);
  });

  it('accepts minutes as the source and leaves the result id empty', async () => {
    const t = setup();

    const result = await t.useCase.execute({
      ...command,
      source: { type: 'MINUTES', minutesId: 'minutes-1' },
    });

    expect(result).toMatchObject({
      sourceType: 'MINUTES',
      attributeResultId: null,
      minutesId: 'minutes-1',
    });
  });
});
