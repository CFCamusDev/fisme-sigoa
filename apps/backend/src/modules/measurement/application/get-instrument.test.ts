import { instrumentDtoSchema } from '@sigoa/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { CriterionLevel } from '../domain/entities/criterion-level.js';
import type { InstrumentCriterion } from '../domain/entities/instrument-criterion.js';
import type { Instrument } from '../domain/entities/instrument.js';
import { InstrumentNotFoundError } from '../domain/errors/instrument-errors.js';
import type { CriterionLevelRepository } from '../domain/ports/criterion-level-repository.js';
import type { InstrumentCriterionRepository } from '../domain/ports/instrument-criterion-repository.js';
import type { InstrumentObservationRepository } from '../domain/ports/instrument-observation-repository.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import { GetInstrumentUseCase } from './get-instrument.js';

describe('GetInstrumentUseCase (HU-055, INC-4)', () => {
  let instrumentRepository: MockProxy<InstrumentRepository>;
  let criterionRepository: MockProxy<InstrumentCriterionRepository>;
  let levelRepository: MockProxy<CriterionLevelRepository>;
  let observationRepository: MockProxy<InstrumentObservationRepository>;
  let permissionChecker: MockProxy<InstrumentPermissionChecker>;
  let useCase: GetInstrumentUseCase;

  const NOW = new Date('2026-12-07T12:00:00Z');

  const courseInstrument: Instrument = {
    id: 'inst-1',
    courseOfferingId: 'offering-1',
    exampleCode: null,
    isExample: false,
    type: 'CHECKLIST',
    title: 'Lista de cotejo',
    version: 1,
    status: 'DRAFT',
    maxScore: 2,
    sourceInstrumentId: null,
    createdBy: 'teacher-1',
    updatedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
  };

  const exampleInstrument: Instrument = {
    ...courseInstrument,
    id: 'example-1',
    courseOfferingId: null,
    exampleCode: 'INS-CHECK-TESIS2',
    isExample: true,
    status: 'APPROVED',
    createdBy: null,
  };

  const criteria: InstrumentCriterion[] = [
    {
      id: 'crit-1',
      instrumentId: 'inst-1',
      order: 1,
      description: 'Ítem 1',
      createdAt: NOW,
      updatedAt: NOW,
    },
  ];

  const levels: CriterionLevel[] = [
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
  ];

  beforeEach(() => {
    instrumentRepository = mock<InstrumentRepository>();
    criterionRepository = mock<InstrumentCriterionRepository>();
    levelRepository = mock<CriterionLevelRepository>();
    observationRepository = mock<InstrumentObservationRepository>();
    permissionChecker = mock<InstrumentPermissionChecker>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    permissionChecker.assertAllowedOnResource.mockResolvedValue(undefined);
    instrumentRepository.findById.mockResolvedValue(courseInstrument);
    criterionRepository.listByInstrument.mockResolvedValue(criteria);
    levelRepository.listByInstrument.mockResolvedValue(levels);
    observationRepository.findLatest.mockResolvedValue(null);

    useCase = new GetInstrumentUseCase({
      instrumentRepository,
      criterionRepository,
      levelRepository,
      observationRepository,
      permissionChecker,
    });
  });

  it('returns the full instrument with its criteria and levels', async () => {
    const result = await useCase.execute({
      actorId: 'teacher-1',
      instrumentId: 'inst-1',
    });

    expect(permissionChecker.assertAllowedOnResource).toHaveBeenCalledWith({
      actorId: 'teacher-1',
      permission: 'instrumento.ver',
      resource: { type: 'COURSE_OFFERING', id: 'offering-1' },
    });
    expect(() => instrumentDtoSchema.parse(result.instrument)).not.toThrow();
    expect(result.instrument.criteria).toHaveLength(1);
    expect(result.instrument.criteria[0]?.levels).toHaveLength(2);
  });

  it('lets any viewer read an example', async () => {
    instrumentRepository.findById.mockResolvedValue(exampleInstrument);

    const result = await useCase.execute({
      actorId: 'teacher-2',
      instrumentId: 'example-1',
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'teacher-2',
      permission: 'instrumento.ver',
      scope: 'OWN',
    });
    expect(permissionChecker.assertAllowedOnResource).not.toHaveBeenCalled();
    expect(result.instrument.exampleCode).toBe('INS-CHECK-TESIS2');
  });

  it("denies another teacher's instrument", async () => {
    permissionChecker.assertAllowedOnResource.mockRejectedValue(
      new ForbiddenError('No tienes acceso a este curso.'),
    );

    await expect(
      useCase.execute({
        actorId: 'other-teacher',
        instrumentId: 'inst-1',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(criterionRepository.listByInstrument).not.toHaveBeenCalled();
  });

  it('answers 403 to a teacher and 404 to a global holder for an unknown id', async () => {
    instrumentRepository.findById.mockResolvedValue(null);

    permissionChecker.assertAllowedOnResource.mockRejectedValueOnce(
      new ForbiddenError('Acceso denegado.'),
    );
    await expect(
      useCase.execute({
        actorId: 'teacher-1',
        instrumentId: 'missing-id',
      }),
    ).rejects.toThrow(ForbiddenError);

    permissionChecker.assertAllowedOnResource.mockResolvedValueOnce(undefined);
    await expect(
      useCase.execute({
        actorId: 'president-1',
        instrumentId: 'missing-id',
      }),
    ).rejects.toThrow(InstrumentNotFoundError);
  });

  it('includes the latest observation when the instrument is RETURNED and hides it otherwise', async () => {
    instrumentRepository.findById.mockResolvedValue({
      ...courseInstrument,
      status: 'RETURNED',
    });
    observationRepository.findLatest.mockResolvedValue({
      id: 'obs-1',
      instrumentId: 'inst-1',
      comment: 'Ajustar el nivel 2.',
      observedBy: 'chair-1',
      createdAt: NOW,
    });

    const returnedResult = await useCase.execute({
      actorId: 'teacher-1',
      instrumentId: 'inst-1',
    });

    expect(returnedResult.instrument.observation).toEqual({
      id: 'obs-1',
      comment: 'Ajustar el nivel 2.',
      observedAt: NOW.toISOString(),
    });

    observationRepository.findLatest.mockClear();
    instrumentRepository.findById.mockResolvedValue({
      ...courseInstrument,
      status: 'PENDING_APPROVAL',
    });

    const pendingResult = await useCase.execute({
      actorId: 'teacher-1',
      instrumentId: 'inst-1',
    });

    expect(pendingResult.instrument.observation).toBeNull();
    expect(observationRepository.findLatest).not.toHaveBeenCalled();
  });
});
