import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CriterionLevel } from '../domain/entities/criterion-level.js';
import type { Indicator } from '../domain/entities/indicator.js';
import type { IndicatorCriterion } from '../domain/entities/indicator-criterion.js';
import type { InstrumentCriterion } from '../domain/entities/instrument-criterion.js';
import type { Instrument } from '../domain/entities/instrument.js';
import {
  InstrumentNotFoundError,
  InstrumentNotSubmittableError,
  InvalidInstrumentTransitionError,
} from '../domain/errors/instrument-errors.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { IndicatorCriterionRepository } from '../domain/ports/indicator-criterion-repository.js';
import type { IndicatorRepository } from '../domain/ports/indicator-repository.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import { SubmitInstrumentUseCase } from './submit-instrument.js';

describe('SubmitInstrumentUseCase (HU-057, T-057-13)', () => {
  let instrumentRepository: MockProxy<InstrumentRepository>;
  let criterionRepository: MockProxy<InstrumentCriterionRepository>;
  let levelRepository: MockProxy<CriterionLevelRepository>;
  let indicatorRepository: MockProxy<IndicatorRepository>;
  let indicatorCriterionRepository: MockProxy<IndicatorCriterionRepository>;
  let permissionChecker: MockProxy<InstrumentPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: SubmitInstrumentUseCase;

  const NOW = new Date('2026-12-07T12:00:00Z');
  const UPDATED_AT = new Date('2026-12-07T13:00:00Z');

  function makeInstrument(overrides: Partial<Instrument> = {}): Instrument {
    return {
      id: 'inst-1',
      courseOfferingId: 'offering-1',
      exampleCode: null,
      isExample: false,
      type: 'RUBRIC',
      title: 'Rúbrica de Tesis II',
      version: 1,
      status: 'DRAFT',
      maxScore: 4,
      sourceInstrumentId: null,
      createdBy: 'teacher-1',
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    };
  }

  function makeCriteria(): InstrumentCriterion[] {
    return [
      {
        id: 'crit-1',
        instrumentId: 'inst-1',
        order: 1,
        description: 'Calidad del análisis',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];
  }

  function makeLevels(): CriterionLevel[] {
    return [
      {
        id: 'lvl-1',
        criterionId: 'crit-1',
        order: 1,
        label: 'Excelente',
        descriptor: 'Sobresaliente',
        score: 4,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'lvl-2',
        criterionId: 'crit-1',
        order: 2,
        label: 'Inicial',
        descriptor: 'Básico',
        score: 1,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];
  }

  function makeIndicators(): Indicator[] {
    return [
      {
        id: 'ind-1',
        instrumentId: 'inst-1',
        attributeId: 'attr-1',
        code: 'ID01',
        calculationMode: 'SUM',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];
  }

  function makeLinks(): IndicatorCriterion[] {
    return [{ indicatorId: 'ind-1', criterionId: 'crit-1' }];
  }

  beforeEach(() => {
    instrumentRepository = mock<InstrumentRepository>();
    criterionRepository = mock<InstrumentCriterionRepository>();
    levelRepository = mock<CriterionLevelRepository>();
    indicatorRepository = mock<IndicatorRepository>();
    indicatorCriterionRepository = mock<IndicatorCriterionRepository>();
    permissionChecker = mock<InstrumentPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = new InMemoryAuditLogger();

    unitOfWork.run.mockImplementation(async (work) => work());
    permissionChecker.assertAllowedOnResource.mockResolvedValue();

    useCase = new SubmitInstrumentUseCase({
      instrumentRepository,
      criterionRepository,
      levelRepository,
      indicatorRepository,
      indicatorCriterionRepository,
      permissionChecker,
      unitOfWork,
      auditLogger,
    });
  });

  it('checks permission before revealing existence or reading criteria', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(null);
    permissionChecker.assertAllowedOnResource.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(useCase.execute({ actorId: 'user-1', instrumentId: 'inst-1' })).rejects.toThrow(
      ForbiddenError,
    );

    expect(criterionRepository.listByInstrument).not.toHaveBeenCalled();
    expect(indicatorRepository.listByInstrument).not.toHaveBeenCalled();
    expect(instrumentRepository.transitionStatus).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('throws InstrumentNotFoundError when the instrument does not exist', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      useCase.execute({ actorId: 'teacher-1', instrumentId: 'missing' }),
    ).rejects.toThrow(InstrumentNotFoundError);
  });

  it('rejects non-submittable statuses and institutional examples', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(
      makeInstrument({ status: 'APPROVED' }),
    );
    await expect(useCase.execute({ actorId: 'teacher-1', instrumentId: 'inst-1' })).rejects.toThrow(
      InvalidInstrumentTransitionError,
    );

    instrumentRepository.findByIdForUpdate.mockResolvedValue(
      makeInstrument({ courseOfferingId: null, isExample: true, exampleCode: 'EX-1' }),
    );
    await expect(useCase.execute({ actorId: 'teacher-1', instrumentId: 'inst-1' })).rejects.toThrow(
      InstrumentNotSubmittableError,
    );
  });

  it('rejects submission when criteria are missing or criteria lack indicator mapping', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(makeInstrument());
    criterionRepository.listByInstrument.mockResolvedValue([]);
    levelRepository.listByInstrument.mockResolvedValue([]);
    indicatorRepository.listByInstrument.mockResolvedValue([]);
    indicatorCriterionRepository.listByInstrument.mockResolvedValue([]);

    await expect(useCase.execute({ actorId: 'teacher-1', instrumentId: 'inst-1' })).rejects.toThrow(
      InstrumentNotSubmittableError,
    );

    criterionRepository.listByInstrument.mockResolvedValue(makeCriteria());
    levelRepository.listByInstrument.mockResolvedValue(makeLevels());
    indicatorRepository.listByInstrument.mockResolvedValue(makeIndicators());
    indicatorCriterionRepository.listByInstrument.mockResolvedValue([]);

    await expect(
      useCase.execute({ actorId: 'teacher-1', instrumentId: 'inst-1' }),
    ).rejects.toMatchObject({
      reasons: ['Faltan indicadores para 1 criterio.'],
    });
  });

  it('submits a DRAFT or RETURNED instrument, logs audit before/after, and parses the DTO', async () => {
    for (const initialStatus of ['DRAFT', 'RETURNED'] as const) {
      auditLogger.clear();
      const current = makeInstrument({ status: initialStatus });
      const updated = makeInstrument({
        status: 'PENDING_APPROVAL',
        updatedBy: 'teacher-1',
        updatedAt: UPDATED_AT,
      });

      instrumentRepository.findByIdForUpdate.mockResolvedValue(current);
      criterionRepository.listByInstrument.mockResolvedValue(makeCriteria());
      levelRepository.listByInstrument.mockResolvedValue(makeLevels());
      indicatorRepository.listByInstrument.mockResolvedValue(makeIndicators());
      indicatorCriterionRepository.listByInstrument.mockResolvedValue(makeLinks());
      instrumentRepository.transitionStatus.mockResolvedValue(updated);

      const result = await useCase.execute({ actorId: 'teacher-1', instrumentId: 'inst-1' });

      expect(result).toEqual({
        id: 'inst-1',
        status: 'PENDING_APPROVAL',
        version: 1,
        updatedAt: UPDATED_AT.toISOString(),
        observation: null,
      });
      expect(auditLogger.events).toEqual([
        {
          action: 'STATE_CHANGE',
          entity: 'Instrument',
          entityId: 'inst-1',
          before: { status: initialStatus },
          after: { status: 'PENDING_APPROVAL' },
          actor: 'teacher-1',
        },
      ]);
    }
  });

  it('throws 409 InvalidInstrumentTransitionError when conditional transition misses', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(makeInstrument({ status: 'DRAFT' }));
    criterionRepository.listByInstrument.mockResolvedValue(makeCriteria());
    levelRepository.listByInstrument.mockResolvedValue(makeLevels());
    indicatorRepository.listByInstrument.mockResolvedValue(makeIndicators());
    indicatorCriterionRepository.listByInstrument.mockResolvedValue(makeLinks());
    instrumentRepository.transitionStatus.mockResolvedValue(null);

    await expect(useCase.execute({ actorId: 'teacher-1', instrumentId: 'inst-1' })).rejects.toThrow(
      InvalidInstrumentTransitionError,
    );
    expect(auditLogger.events).toHaveLength(0);
  });
});
