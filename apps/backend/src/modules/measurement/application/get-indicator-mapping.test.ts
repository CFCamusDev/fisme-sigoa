import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { CriterionLevel } from '../domain/entities/criterion-level.js';
import type { Indicator } from '../domain/entities/indicator.js';
import type { InstrumentCriterion } from '../domain/entities/instrument-criterion.js';
import type { Instrument } from '../domain/entities/instrument.js';
import { InstrumentNotFoundError } from '../domain/errors/instrument-errors.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { IndicatorCriterionRepository } from '../domain/ports/indicator-criterion-repository.js';
import type { IndicatorRepository } from '../domain/ports/indicator-repository.js';
import type { InstrumentAttributeReader } from '../domain/ports/instrument-attribute-reader.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import { GetIndicatorMappingUseCase } from './get-indicator-mapping.js';

describe('GetIndicatorMappingUseCase (HU-056, INC-2, T-056-13)', () => {
  let instrumentRepository: MockProxy<InstrumentRepository>;
  let criterionRepository: MockProxy<InstrumentCriterionRepository>;
  let levelRepository: MockProxy<CriterionLevelRepository>;
  let indicatorRepository: MockProxy<IndicatorRepository>;
  let indicatorCriterionRepository: MockProxy<IndicatorCriterionRepository>;
  let attributeReader: MockProxy<InstrumentAttributeReader>;
  let permissionChecker: MockProxy<InstrumentPermissionChecker>;
  let useCase: GetIndicatorMappingUseCase;

  const NOW = new Date('2026-12-07T12:00:00Z');

  function makeInstrument(overrides: Partial<Instrument> = {}): Instrument {
    const courseOfferingId =
      overrides.courseOfferingId === undefined ? 'offering-1' : overrides.courseOfferingId;
    return {
      id: 'inst-1',
      courseOfferingId,
      exampleCode: courseOfferingId === null ? 'INS-RUBRIC-1' : null,
      isExample: courseOfferingId === null,
      type: 'RUBRIC',
      title: 'Rúbrica de prueba',
      version: 1,
      status: 'DRAFT',
      maxScore: 8,
      sourceInstrumentId: null,
      createdBy: courseOfferingId === null ? null : 'teacher-1',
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
        description: 'Criterio 1',
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'crit-2',
        instrumentId: 'inst-1',
        order: 2,
        description: 'Criterio 2',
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
        label: 'Alto',
        descriptor: 'Bien',
        score: 4,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'lvl-2',
        criterionId: 'crit-2',
        order: 1,
        label: 'Alto',
        descriptor: 'Bien',
        score: 4,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];
  }

  beforeEach(() => {
    instrumentRepository = mock<InstrumentRepository>();
    criterionRepository = mock<InstrumentCriterionRepository>();
    levelRepository = mock<CriterionLevelRepository>();
    indicatorRepository = mock<IndicatorRepository>();
    indicatorCriterionRepository = mock<IndicatorCriterionRepository>();
    attributeReader = mock<InstrumentAttributeReader>();
    permissionChecker = mock<InstrumentPermissionChecker>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    permissionChecker.assertAllowedOnResource.mockResolvedValue(undefined);
    criterionRepository.listByInstrument.mockResolvedValue(makeCriteria());
    levelRepository.listByInstrument.mockResolvedValue(makeLevels());
    indicatorRepository.listByInstrument.mockResolvedValue([]);
    indicatorCriterionRepository.listByInstrument.mockResolvedValue([]);
    attributeReader.listCourseAttributes.mockResolvedValue([
      { id: 'attr-1', code: 'AG-C01', name: 'Atributo 1', order: 1 },
    ]);

    useCase = new GetIndicatorMappingUseCase({
      instrumentRepository,
      criterionRepository,
      levelRepository,
      indicatorRepository,
      indicatorCriterionRepository,
      attributeReader,
      permissionChecker,
    });
  });

  it('returns an empty mapping with availableAttributes for a course instrument', async () => {
    instrumentRepository.findById.mockResolvedValue(makeInstrument());

    const result = await useCase.execute({
      actorId: 'teacher-1',
      instrumentId: 'inst-1',
    });

    expect(permissionChecker.assertAllowedOnResource).toHaveBeenCalledWith({
      actorId: 'teacher-1',
      permission: 'instrumento.ver',
      resource: { type: 'COURSE_OFFERING', id: 'offering-1' },
    });
    expect(result).toEqual({
      attributeId: null,
      indicators: [],
      unmappedCriterionIds: ['crit-1', 'crit-2'],
      complete: false,
      availableAttributes: [{ id: 'attr-1', code: 'AG-C01', name: 'Atributo 1' }],
    });
  });

  it('checks OWN scope and returns empty availableAttributes for an example instrument', async () => {
    instrumentRepository.findById.mockResolvedValue(makeInstrument({ courseOfferingId: null }));

    const result = await useCase.execute({
      actorId: 'teacher-1',
      instrumentId: 'inst-1',
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'teacher-1',
      permission: 'instrumento.ver',
      scope: 'OWN',
    });
    expect(attributeReader.listCourseAttributes).not.toHaveBeenCalled();
    expect(result.availableAttributes).toEqual([]);
  });

  it('checks permission before throwing InstrumentNotFoundError when missing', async () => {
    instrumentRepository.findById.mockResolvedValue(null);
    permissionChecker.assertAllowedOnResource.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({ actorId: 'other-user', instrumentId: 'missing' }),
    ).rejects.toBeInstanceOf(ForbiddenError);

    permissionChecker.assertAllowedOnResource.mockResolvedValue(undefined);
    await expect(
      useCase.execute({ actorId: 'admin-1', instrumentId: 'missing' }),
    ).rejects.toBeInstanceOf(InstrumentNotFoundError);
  });

  it('marks mapping incomplete when an indicator has no linked criteria after cascade (D10)', async () => {
    const indicators: Indicator[] = [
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
    instrumentRepository.findById.mockResolvedValue(makeInstrument());
    indicatorRepository.listByInstrument.mockResolvedValue(indicators);
    indicatorCriterionRepository.listByInstrument.mockResolvedValue([
      { indicatorId: 'ind-1', criterionId: 'crit-1' },
      { indicatorId: 'ind-1', criterionId: 'crit-2' },
    ]);

    const result = await useCase.execute({
      actorId: 'teacher-1',
      instrumentId: 'inst-1',
    });

    expect(result.unmappedCriterionIds).toEqual([]);
    expect(result.complete).toBe(false);
    expect(result.indicators[1]?.criterionIds).toEqual([]);
    expect(result.indicators[1]?.maxScore).toBe(0);
  });
});
