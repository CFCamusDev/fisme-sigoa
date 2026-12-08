import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { Instrument } from '../domain/entities/instrument.js';
import {
  InstrumentNotFoundError,
  InstrumentObservationRequiredError,
  InvalidInstrumentTransitionError,
} from '../domain/errors/instrument-errors.js';
import { INSTRUMENT_OBSERVATION_MAX_LENGTH } from '../domain/policies/instrument-transitions.js';
import type { InstrumentObservationRepository } from '../domain/ports/instrument-observation-repository.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import { ObserveInstrumentUseCase } from './observe-instrument.js';

describe('ObserveInstrumentUseCase (HU-057, T-057-14)', () => {
  let instrumentRepository: MockProxy<InstrumentRepository>;
  let observationRepository: MockProxy<InstrumentObservationRepository>;
  let permissionChecker: MockProxy<InstrumentPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: ObserveInstrumentUseCase;

  const NOW = new Date('2026-12-07T12:00:00Z');
  const OBSERVED_AT = new Date('2026-12-07T13:00:00Z');

  function makeInstrument(overrides: Partial<Instrument> = {}): Instrument {
    return {
      id: 'inst-1',
      courseOfferingId: 'offering-1',
      exampleCode: null,
      isExample: false,
      type: 'RUBRIC',
      title: 'Rúbrica de Tesis II',
      version: 1,
      status: 'PENDING_APPROVAL',
      maxScore: 20,
      sourceInstrumentId: null,
      createdBy: 'teacher-1',
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    };
  }

  beforeEach(() => {
    instrumentRepository = mock<InstrumentRepository>();
    observationRepository = mock<InstrumentObservationRepository>();
    permissionChecker = mock<InstrumentPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = new InMemoryAuditLogger();

    unitOfWork.run.mockImplementation(async (work) => work());
    permissionChecker.assertAllowed.mockResolvedValue();

    useCase = new ObserveInstrumentUseCase({
      instrumentRepository,
      observationRepository,
      permissionChecker,
      unitOfWork,
      auditLogger,
    });
  });

  it('checks GLOBAL permission before reading the instrument', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(
      useCase.execute({
        actorId: 'teacher-1',
        instrumentId: 'inst-1',
        comment: 'Falta detalle.',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(instrumentRepository.findByIdForUpdate).not.toHaveBeenCalled();
    expect(observationRepository.create).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('throws InstrumentNotFoundError when the instrument does not exist', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      useCase.execute({
        actorId: 'chair-1',
        instrumentId: 'missing',
        comment: 'Falta detalle.',
      }),
    ).rejects.toThrow(InstrumentNotFoundError);
  });

  it('rejects instruments not in PENDING_APPROVAL', async () => {
    for (const status of ['DRAFT', 'RETURNED', 'APPROVED', 'OBSOLETE'] as const) {
      instrumentRepository.findByIdForUpdate.mockResolvedValue(makeInstrument({ status }));

      await expect(
        useCase.execute({
          actorId: 'chair-1',
          instrumentId: 'inst-1',
          comment: 'Observación válida.',
        }),
      ).rejects.toThrow(InvalidInstrumentTransitionError);
    }
  });

  it('rejects empty, whitespace-only, or oversized comments', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(makeInstrument());

    await expect(
      useCase.execute({
        actorId: 'chair-1',
        instrumentId: 'inst-1',
        comment: '   ',
      }),
    ).rejects.toThrow(InstrumentObservationRequiredError);

    await expect(
      useCase.execute({
        actorId: 'chair-1',
        instrumentId: 'inst-1',
        comment: 'a'.repeat(INSTRUMENT_OBSERVATION_MAX_LENGTH + 1),
      }),
    ).rejects.toThrow(InstrumentObservationRequiredError);

    expect(instrumentRepository.transitionStatus).not.toHaveBeenCalled();
  });

  it('stores the observation and returns the instrument as RETURNED', async () => {
    const current = makeInstrument({ status: 'PENDING_APPROVAL' });
    const updated = makeInstrument({
      status: 'RETURNED',
      updatedBy: 'chair-1',
      updatedAt: OBSERVED_AT,
    });

    instrumentRepository.findByIdForUpdate.mockResolvedValue(current);
    instrumentRepository.transitionStatus.mockResolvedValue(updated);
    observationRepository.create.mockResolvedValue({
      id: 'obs-1',
      instrumentId: 'inst-1',
      comment: 'Precisar el criterio 2.',
      observedBy: 'chair-1',
      createdAt: OBSERVED_AT,
    });

    const result = await useCase.execute({
      actorId: 'chair-1',
      instrumentId: 'inst-1',
      comment: '  Precisar el criterio 2.  ',
    });

    expect(result).toEqual({
      id: 'inst-1',
      status: 'RETURNED',
      version: 1,
      updatedAt: OBSERVED_AT.toISOString(),
      observation: {
        id: 'obs-1',
        comment: 'Precisar el criterio 2.',
        observedAt: OBSERVED_AT.toISOString(),
      },
    });
    expect(auditLogger.events).toEqual([
      {
        action: 'STATE_CHANGE',
        entity: 'Instrument',
        entityId: 'inst-1',
        before: { status: 'PENDING_APPROVAL' },
        after: { status: 'RETURNED', observationId: 'obs-1' },
        actor: 'chair-1',
      },
    ]);
  });

  it('rejects a second concurrent observation with 409 and writes nothing', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(makeInstrument());
    instrumentRepository.transitionStatus.mockResolvedValue(null);

    await expect(
      useCase.execute({
        actorId: 'chair-1',
        instrumentId: 'inst-1',
        comment: 'Segunda observación.',
      }),
    ).rejects.toThrow(InvalidInstrumentTransitionError);

    expect(observationRepository.create).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });
});
