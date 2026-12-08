import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CriterionLevel } from '../domain/entities/criterion-level.js';
import type { Indicator } from '../domain/entities/indicator.js';
import type { InstrumentCriterion } from '../domain/entities/instrument-criterion.js';
import type { Instrument } from '../domain/entities/instrument.js';
import { IndicatorAttributeNotAllowedError } from '../domain/errors/indicator-errors.js';
import {
  InstrumentNotEditableError,
  InstrumentNotFoundError,
} from '../domain/errors/instrument-errors.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { IndicatorCriterionRepository } from '../domain/ports/indicator-criterion-repository.js';
import type { IndicatorRepository } from '../domain/ports/indicator-repository.js';
import type { InstrumentAttributeReader } from '../domain/ports/instrument-attribute-reader.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import { DefineIndicatorsUseCase } from './define-indicators.js';

describe('DefineIndicatorsUseCase (HU-056, T-056-13)', () => {
  let instrumentRepository: MockProxy<InstrumentRepository>;
  let criterionRepository: MockProxy<InstrumentCriterionRepository>;
  let levelRepository: MockProxy<CriterionLevelRepository>;
  let indicatorRepository: MockProxy<IndicatorRepository>;
  let indicatorCriterionRepository: MockProxy<IndicatorCriterionRepository>;
  let attributeReader: MockProxy<InstrumentAttributeReader>;
  let permissionChecker: MockProxy<InstrumentPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let seq: number;
  let useCase: DefineIndicatorsUseCase;

  const NOW = new Date('2026-12-07T12:00:00Z');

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
      maxScore: 20,
      sourceInstrumentId: null,
      createdBy: 'teacher-1',
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    };
  }

  function makeCriteria(count: number): InstrumentCriterion[] {
    return Array.from({ length: count }, (_, index) => ({
      id: `crit-${index + 1}`,
      instrumentId: 'inst-1',
      order: index + 1,
      description: `Criterio ${index + 1}`,
      createdAt: NOW,
      updatedAt: NOW,
    }));
  }

  function makeLevels(scores: number[]): CriterionLevel[] {
    return scores.map((score, index) => ({
      id: `lvl-${index + 1}`,
      criterionId: `crit-${index + 1}`,
      order: 1,
      label: 'Excelente',
      descriptor: 'Sobresaliente',
      score,
      createdAt: NOW,
      updatedAt: NOW,
    }));
  }

  beforeEach(() => {
    instrumentRepository = mock<InstrumentRepository>();
    criterionRepository = mock<InstrumentCriterionRepository>();
    levelRepository = mock<CriterionLevelRepository>();
    indicatorRepository = mock<IndicatorRepository>();
    indicatorCriterionRepository = mock<IndicatorCriterionRepository>();
    attributeReader = mock<InstrumentAttributeReader>();
    permissionChecker = mock<InstrumentPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = new InMemoryAuditLogger();
    seq = 0;

    unitOfWork.run.mockImplementation(async (work) => work());
    permissionChecker.assertAllowedOnResource.mockResolvedValue(undefined);
    attributeReader.listCourseAttributes.mockResolvedValue([
      { id: 'attr-1', code: 'AG-C01', name: 'Atributo 1', order: 1 },
    ]);
    indicatorRepository.listByInstrument.mockResolvedValue([]);
    indicatorCriterionRepository.listByInstrument.mockResolvedValue([]);

    indicatorRepository.applyChanges.mockImplementation(async (input) =>
      input.upserts.map((item) => ({
        id: item.id,
        instrumentId: input.instrumentId,
        attributeId: item.attributeId,
        code: item.code,
        calculationMode: item.calculationMode,
        createdAt: NOW,
        updatedAt: NOW,
      })),
    );
    indicatorCriterionRepository.replaceForIndicators.mockImplementation(async (input) => [
      ...input.links,
    ]);

    useCase = new DefineIndicatorsUseCase({
      instrumentRepository,
      criterionRepository,
      levelRepository,
      indicatorRepository,
      indicatorCriterionRepository,
      attributeReader,
      permissionChecker,
      unitOfWork,
      auditLogger,
      generateId: () => `ind-${++seq}`,
    });
  });

  it('creates ID01 to ID05 in one-to-one mode and audits before and after', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(makeInstrument());
    criterionRepository.listByInstrument.mockResolvedValue(makeCriteria(5));
    levelRepository.listByInstrument.mockResolvedValue(makeLevels([4, 4, 4, 4, 4]));

    const result = await useCase.execute({
      actorId: 'teacher-1',
      instrumentId: 'inst-1',
      input: { mode: 'ONE_TO_ONE', attributeId: 'attr-1' },
      ip: '127.0.0.1',
    });

    expect(result.changed).toBe(true);
    expect(result.mapping.attributeId).toBe('attr-1');
    expect(result.mapping.complete).toBe(true);
    expect(result.mapping.unmappedCriterionIds).toEqual([]);
    expect(result.mapping.indicators.map((ind) => ind.code)).toEqual([
      'ID01',
      'ID02',
      'ID03',
      'ID04',
      'ID05',
    ]);
    expect(result.mapping.indicators.every((ind) => ind.maxScore === 4)).toBe(true);

    expect(auditLogger.entries).toHaveLength(1);
    expect(auditLogger.entries[0]?.action).toBe('UPDATE');
    expect(auditLogger.entries[0]?.entity).toBe('Instrument');
    expect(auditLogger.entries[0]?.before).toEqual({ indicators: [] });
    expect((auditLogger.entries[0]?.after as { indicators: unknown[] }).indicators).toHaveLength(5);
  });

  it('returns the maximum score of each grouped indicator by sum and by average', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(makeInstrument());
    criterionRepository.listByInstrument.mockResolvedValue(makeCriteria(5));
    levelRepository.listByInstrument.mockResolvedValue(makeLevels([4, 5, 3, 4, 4]));

    const sumResult = await useCase.execute({
      actorId: 'teacher-1',
      instrumentId: 'inst-1',
      input: {
        mode: 'GROUPED',
        attributeId: 'attr-1',
        calculationMode: 'SUM',
        indicators: [
          { criterionIds: ['crit-1', 'crit-2'] },
          { criterionIds: ['crit-3', 'crit-4'] },
          { criterionIds: ['crit-5'] },
        ],
      },
    });
    expect(sumResult.mapping.indicators.map((ind) => ind.maxScore)).toEqual([9, 7, 4]);

    const avgResult = await useCase.execute({
      actorId: 'teacher-1',
      instrumentId: 'inst-1',
      input: {
        mode: 'GROUPED',
        attributeId: 'attr-1',
        calculationMode: 'AVERAGE',
        indicators: [
          { criterionIds: ['crit-1', 'crit-2'] },
          { criterionIds: ['crit-3', 'crit-4'] },
          { criterionIds: ['crit-5'] },
        ],
      },
    });
    expect(avgResult.mapping.indicators.map((ind) => ind.maxScore)).toEqual([4.5, 3.5, 4]);
  });

  it('reports unmapped criteria and an incomplete mapping when a criterion is left out', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(makeInstrument());
    criterionRepository.listByInstrument.mockResolvedValue(makeCriteria(3));
    levelRepository.listByInstrument.mockResolvedValue(makeLevels([4, 4, 4]));

    const result = await useCase.execute({
      actorId: 'teacher-1',
      instrumentId: 'inst-1',
      input: {
        mode: 'GROUPED',
        attributeId: 'attr-1',
        calculationMode: 'SUM',
        indicators: [{ criterionIds: ['crit-1', 'crit-2'] }],
      },
    });

    expect(result.mapping.complete).toBe(false);
    expect(result.mapping.unmappedCriterionIds).toEqual(['crit-3']);
  });

  it('rejects with forbidden before revealing whether the instrument exists', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(null);
    permissionChecker.assertAllowedOnResource.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({
        actorId: 'other-teacher',
        instrumentId: 'missing-id',
        input: { mode: 'ONE_TO_ONE', attributeId: 'attr-1' },
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    expect(permissionChecker.assertAllowedOnResource).toHaveBeenCalledWith({
      actorId: 'other-teacher',
      permission: 'instrumento.editar',
      resource: { type: 'COURSE_OFFERING', id: 'missing-id' },
    });

    permissionChecker.assertAllowedOnResource.mockResolvedValue(undefined);
    await expect(
      useCase.execute({
        actorId: 'admin-1',
        instrumentId: 'missing-id',
        input: { mode: 'ONE_TO_ONE', attributeId: 'attr-1' },
      }),
    ).rejects.toBeInstanceOf(InstrumentNotFoundError);
  });

  it('rejects an instrument that is not editable', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(
      makeInstrument({ status: 'APPROVED' }),
    );

    await expect(
      useCase.execute({
        actorId: 'teacher-1',
        instrumentId: 'inst-1',
        input: { mode: 'ONE_TO_ONE', attributeId: 'attr-1' },
      }),
    ).rejects.toBeInstanceOf(InstrumentNotEditableError);
  });

  it('rejects an attribute that is not a direct measurement of the course', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(makeInstrument());
    criterionRepository.listByInstrument.mockResolvedValue(makeCriteria(2));
    levelRepository.listByInstrument.mockResolvedValue(makeLevels([4, 4]));

    await expect(
      useCase.execute({
        actorId: 'teacher-1',
        instrumentId: 'inst-1',
        input: { mode: 'ONE_TO_ONE', attributeId: 'attr-forbidden' },
      }),
    ).rejects.toBeInstanceOf(IndicatorAttributeNotAllowedError);
  });

  it('does not write or audit when the same mapping is saved twice', async () => {
    const currentIndicators: Indicator[] = [
      {
        id: 'ind-1',
        instrumentId: 'inst-1',
        attributeId: 'attr-1',
        code: 'ID01',
        calculationMode: 'SUM',
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'ind-2',
        instrumentId: 'inst-1',
        attributeId: 'attr-1',
        code: 'ID02',
        calculationMode: 'SUM',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];

    instrumentRepository.findByIdForUpdate.mockResolvedValue(makeInstrument());
    criterionRepository.listByInstrument.mockResolvedValue(makeCriteria(2));
    levelRepository.listByInstrument.mockResolvedValue(makeLevels([4, 4]));
    indicatorRepository.listByInstrument.mockResolvedValue(currentIndicators);
    indicatorCriterionRepository.listByInstrument.mockResolvedValue([
      { indicatorId: 'ind-1', criterionId: 'crit-1' },
      { indicatorId: 'ind-2', criterionId: 'crit-2' },
    ]);

    const result = await useCase.execute({
      actorId: 'teacher-1',
      instrumentId: 'inst-1',
      input: { mode: 'ONE_TO_ONE', attributeId: 'attr-1' },
    });

    expect(result.changed).toBe(false);
    expect(indicatorRepository.applyChanges).not.toHaveBeenCalled();
    expect(indicatorCriterionRepository.replaceForIndicators).not.toHaveBeenCalled();
    expect(auditLogger.entries).toHaveLength(0);
  });

  it('parses the response before returning', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(makeInstrument());
    criterionRepository.listByInstrument.mockResolvedValue(makeCriteria(1));
    levelRepository.listByInstrument.mockResolvedValue(makeLevels([4]));
    indicatorRepository.applyChanges.mockResolvedValue([
      {
        id: 'ind-1',
        instrumentId: 'inst-1',
        attributeId: 'attr-1',
        code: 'INVALID',
        calculationMode: 'SUM',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);

    await expect(
      useCase.execute({
        actorId: 'teacher-1',
        instrumentId: 'inst-1',
        input: { mode: 'ONE_TO_ONE', attributeId: 'attr-1' },
      }),
    ).rejects.toThrow();
  });
});
