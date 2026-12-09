import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CriterionLevel } from '../domain/entities/criterion-level.js';
import type { InstrumentCriterion } from '../domain/entities/instrument-criterion.js';
import type { Instrument, InstrumentType } from '../domain/entities/instrument.js';
import {
  InstrumentNotEditableError,
  InstrumentNotFoundError,
} from '../domain/errors/instrument-errors.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import { SaveInstrumentCriteriaUseCase } from './save-instrument-criteria.js';

describe('SaveInstrumentCriteriaUseCase (HU-055, T-055-23)', () => {
  let instrumentRepository: MockProxy<InstrumentRepository>;
  let criterionRepository: MockProxy<InstrumentCriterionRepository>;
  let levelRepository: MockProxy<CriterionLevelRepository>;
  let permissionChecker: MockProxy<InstrumentPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: SaveInstrumentCriteriaUseCase;

  const NOW = new Date('2026-12-07T12:00:00Z');

  function makeInstrument(overrides: Partial<Instrument> = {}): Instrument {
    const courseOfferingId =
      overrides.courseOfferingId === undefined ? 'offering-1' : overrides.courseOfferingId;
    return {
      id: 'inst-1',
      courseOfferingId,
      exampleCode: courseOfferingId === null ? 'INS-RUBRIC-TESIS2' : null,
      isExample: courseOfferingId === null,
      type: 'RUBRIC',
      title: 'Rúbrica de Tesis II',
      version: 1,
      status: 'DRAFT',
      maxScore: 0,
      sourceInstrumentId: null,
      createdBy: courseOfferingId === null ? null : 'teacher-1',
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    };
  }

  function makeRubricInput(count = 5) {
    return Array.from({ length: count }, (_, i) => ({
      description: `Criterio ${i + 1}`,
      levels: [
        { label: 'Excelente', descriptor: 'Sobresaliente', score: 4 },
        { label: 'Bueno', descriptor: 'Adecuado', score: 3 },
        { label: 'Regular', descriptor: 'Básico', score: 2 },
        { label: 'Deficiente', descriptor: 'Insuficiente', score: 1 },
        { label: 'No evidencia', descriptor: 'Sin evidencia', score: 0 },
      ],
    }));
  }

  function makeChecklistInput(count = 10) {
    return Array.from({ length: count }, (_, i) => ({
      description: `Ítem ${i + 1}`,
      levels: [
        { label: 'Sí', descriptor: '', score: 2 },
        { label: 'No', descriptor: '', score: 0 },
      ],
    }));
  }

  function makeObservationInput(count = 5) {
    return Array.from({ length: count }, (_, i) => ({
      description: `Aspecto ${i + 1}`,
      levels: [
        { label: 'Sí', descriptor: '', score: 0 },
        { label: 'No', descriptor: '', score: 0 },
      ],
    }));
  }

  function setupSavedEcho(type: InstrumentType) {
    const base = makeInstrument({ type });
    instrumentRepository.findByIdForUpdate.mockResolvedValue(base);
    criterionRepository.listByInstrument.mockResolvedValue([]);
    levelRepository.listByInstrument.mockResolvedValue([]);

    criterionRepository.applyChanges.mockImplementation(async (input) =>
      input.upserts.map((u): InstrumentCriterion => ({
        id: u.id,
        instrumentId: input.instrumentId,
        order: u.order,
        description: u.description,
        createdAt: NOW,
        updatedAt: NOW,
      })),
    );
    levelRepository.replaceForCriteria.mockImplementation(async (input) =>
      input.levels.map((l): CriterionLevel => ({
        id: l.id,
        criterionId: l.criterionId,
        order: l.order,
        label: l.label,
        descriptor: l.descriptor,
        score: l.score,
        createdAt: NOW,
        updatedAt: NOW,
      })),
    );
    instrumentRepository.updateMaxScore.mockImplementation(async (input) => ({
      ...base,
      maxScore: input.maxScore,
      updatedBy: input.updatedBy,
    }));
  }

  beforeEach(() => {
    instrumentRepository = mock<InstrumentRepository>();
    criterionRepository = mock<InstrumentCriterionRepository>();
    levelRepository = mock<CriterionLevelRepository>();
    permissionChecker = mock<InstrumentPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = new InMemoryAuditLogger();

    permissionChecker.assertAllowedOnResource.mockResolvedValue(undefined);
    unitOfWork.run.mockImplementation(async (callback) => callback());

    let seq = 0;
    useCase = new SaveInstrumentCriteriaUseCase({
      instrumentRepository,
      criterionRepository,
      levelRepository,
      permissionChecker,
      unitOfWork,
      auditLogger,
      generateId: () => {
        seq += 1;
        return `id-${seq}`;
      },
    });
  });

  it('stores the calculated maximum score of a five-criteria rubric and audits before and after', async () => {
    setupSavedEcho('RUBRIC');

    const result = await useCase.execute({
      actorId: 'teacher-1',
      instrumentId: 'inst-1',
      criteria: makeRubricInput(5),
    });

    expect(result.changed).toBe(true);
    expect(result.instrument.maxScore).toBe(20);
    expect(result.instrument.criteria).toHaveLength(5);
    expect(instrumentRepository.updateMaxScore).toHaveBeenCalledWith({
      id: 'inst-1',
      maxScore: 20,
      updatedBy: 'teacher-1',
    });
    expect(auditLogger.events).toHaveLength(1);
    expect(auditLogger.events[0]).toMatchObject({
      action: 'UPDATE',
      entity: 'Instrument',
      entityId: 'inst-1',
      before: { maxScore: 0, criteria: [] },
      after: { maxScore: 20 },
    });
  });

  it('calculates 20 for a ten-item checklist', async () => {
    setupSavedEcho('CHECKLIST');

    const result = await useCase.execute({
      actorId: 'teacher-1',
      instrumentId: 'inst-1',
      criteria: makeChecklistInput(10),
    });

    expect(result.instrument.maxScore).toBe(20);
  });

  it('keeps the maximum score at 0 for an observation guide', async () => {
    setupSavedEcho('OBSERVATION_GUIDE');

    const result = await useCase.execute({
      actorId: 'teacher-1',
      instrumentId: 'inst-1',
      criteria: makeObservationInput(5),
    });

    expect(result.instrument.maxScore).toBe(0);
  });

  it('does not write or audit when nothing changed', async () => {
    const base = makeInstrument({ type: 'CHECKLIST', maxScore: 2 });
    instrumentRepository.findByIdForUpdate.mockResolvedValue(base);
    criterionRepository.listByInstrument.mockResolvedValue([
      {
        id: 'crit-1',
        instrumentId: 'inst-1',
        order: 1,
        description: 'Ítem 1',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);
    levelRepository.listByInstrument.mockResolvedValue([
      {
        id: 'lvl-1',
        criterionId: 'crit-1',
        order: 1,
        label: 'Sí',
        descriptor: '',
        score: 2,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'lvl-2',
        criterionId: 'crit-1',
        order: 2,
        label: 'No',
        descriptor: '',
        score: 0,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);

    const result = await useCase.execute({
      actorId: 'teacher-1',
      instrumentId: 'inst-1',
      criteria: [
        {
          id: 'crit-1',
          description: 'Ítem 1',
          levels: [
            { label: 'Sí', descriptor: '', score: 2 },
            { label: 'No', descriptor: '', score: 0 },
          ],
        },
      ],
    });

    expect(result.changed).toBe(false);
    expect(criterionRepository.applyChanges).not.toHaveBeenCalled();
    expect(levelRepository.replaceForCriteria).not.toHaveBeenCalled();
    expect(instrumentRepository.updateMaxScore).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('rejects a non-editable status', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(
      makeInstrument({ status: 'APPROVED' }),
    );

    await expect(
      useCase.execute({
        actorId: 'teacher-1',
        instrumentId: 'inst-1',
        criteria: makeRubricInput(1),
      }),
    ).rejects.toThrow(InstrumentNotEditableError);

    expect(criterionRepository.applyChanges).not.toHaveBeenCalled();
  });

  it('rejects an example', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(
      makeInstrument({ courseOfferingId: null, status: 'APPROVED' }),
    );

    await expect(
      useCase.execute({
        actorId: 'president-1',
        instrumentId: 'inst-1',
        criteria: makeRubricInput(1),
      }),
    ).rejects.toThrow(InstrumentNotEditableError);

    expect(criterionRepository.applyChanges).not.toHaveBeenCalled();
  });

  it('rejects a missing instrument as forbidden for a teacher and not found for a global holder', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(null);

    permissionChecker.assertAllowedOnResource.mockRejectedValueOnce(
      new ForbiddenError('Acceso denegado.'),
    );
    await expect(
      useCase.execute({
        actorId: 'teacher-1',
        instrumentId: 'missing-id',
        criteria: makeRubricInput(1),
      }),
    ).rejects.toThrow(ForbiddenError);

    permissionChecker.assertAllowedOnResource.mockResolvedValueOnce(undefined);
    await expect(
      useCase.execute({
        actorId: 'president-1',
        instrumentId: 'missing-id',
        criteria: makeRubricInput(1),
      }),
    ).rejects.toThrow(InstrumentNotFoundError);
  });

  it('denies without permission and writes nothing', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(makeInstrument());
    permissionChecker.assertAllowedOnResource.mockRejectedValue(
      new ForbiddenError('Permiso denegado.'),
    );

    await expect(
      useCase.execute({
        actorId: 'viewer-1',
        instrumentId: 'inst-1',
        criteria: makeRubricInput(1),
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(criterionRepository.applyChanges).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('rolls back everything when a level fails to save', async () => {
    setupSavedEcho('RUBRIC');
    levelRepository.replaceForCriteria.mockRejectedValue(new Error('Fallo simulado de BD'));

    await expect(
      useCase.execute({
        actorId: 'teacher-1',
        instrumentId: 'inst-1',
        criteria: makeRubricInput(2),
      }),
    ).rejects.toThrow('Fallo simulado de BD');

    expect(instrumentRepository.updateMaxScore).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });
});
