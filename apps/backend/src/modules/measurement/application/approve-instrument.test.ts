import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { Instrument } from '../domain/entities/instrument.js';
import {
  InstrumentNotFoundError,
  InvalidInstrumentTransitionError,
} from '../domain/errors/instrument-errors.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import { ApproveInstrumentUseCase } from './approve-instrument.js';

describe('ApproveInstrumentUseCase (HU-057, T-057-15)', () => {
  let instrumentRepository: MockProxy<InstrumentRepository>;
  let courseMeasurementRepository: MockProxy<CourseMeasurementRepository>;
  let permissionChecker: MockProxy<InstrumentPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: ApproveInstrumentUseCase;

  const NOW = new Date('2026-12-07T12:00:00Z');
  const APPROVED_AT = new Date('2026-12-07T14:00:00Z');

  function makeInstrument(overrides: Partial<Instrument> = {}): Instrument {
    return {
      id: 'inst-2',
      courseOfferingId: 'offering-1',
      exampleCode: null,
      isExample: false,
      type: 'RUBRIC',
      title: 'Rúbrica de Tesis II',
      version: 2,
      status: 'PENDING_APPROVAL',
      maxScore: 20,
      sourceInstrumentId: 'inst-1',
      createdBy: 'teacher-1',
      updatedBy: null,
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    };
  }

  beforeEach(() => {
    instrumentRepository = mock<InstrumentRepository>();
    courseMeasurementRepository = mock<CourseMeasurementRepository>();
    permissionChecker = mock<InstrumentPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = new InMemoryAuditLogger();

    unitOfWork.run.mockImplementation(async (work) => work());
    permissionChecker.assertAllowed.mockResolvedValue();
    instrumentRepository.listApprovedSiblings.mockResolvedValue([]);
    courseMeasurementRepository.hasMeasurementForInstrument.mockResolvedValue(false);

    useCase = new ApproveInstrumentUseCase({
      instrumentRepository,
      courseMeasurementRepository,
      permissionChecker,
      unitOfWork,
      auditLogger,
    });
  });

  it('checks GLOBAL permission before reading the instrument', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(useCase.execute({ actorId: 'teacher-1', instrumentId: 'inst-2' })).rejects.toThrow(
      ForbiddenError,
    );

    expect(instrumentRepository.findByIdForUpdate).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('throws InstrumentNotFoundError when the instrument does not exist', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(useCase.execute({ actorId: 'chair-1', instrumentId: 'missing' })).rejects.toThrow(
      InstrumentNotFoundError,
    );
  });

  it('rejects instruments not in PENDING_APPROVAL', async () => {
    for (const status of ['DRAFT', 'RETURNED', 'APPROVED', 'OBSOLETE'] as const) {
      instrumentRepository.findByIdForUpdate.mockResolvedValue(makeInstrument({ status }));

      await expect(useCase.execute({ actorId: 'chair-1', instrumentId: 'inst-2' })).rejects.toThrow(
        InvalidInstrumentTransitionError,
      );
    }
  });

  it('approves an instrument in approval and locks it without extra transitions when there are no siblings', async () => {
    const current = makeInstrument({ version: 1, sourceInstrumentId: null });
    const approved = makeInstrument({
      version: 1,
      sourceInstrumentId: null,
      status: 'APPROVED',
      updatedBy: 'chair-1',
      updatedAt: APPROVED_AT,
    });

    instrumentRepository.findByIdForUpdate.mockResolvedValue(current);
    instrumentRepository.transitionStatus.mockResolvedValueOnce(approved);

    const result = await useCase.execute({ actorId: 'chair-1', instrumentId: 'inst-2' });

    expect(result).toEqual({
      id: 'inst-2',
      status: 'APPROVED',
      version: 1,
      updatedAt: APPROVED_AT.toISOString(),
      observation: null,
    });
    expect(instrumentRepository.transitionStatus).toHaveBeenCalledTimes(1);
    expect(auditLogger.events).toEqual([
      {
        action: 'STATE_CHANGE',
        entity: 'Instrument',
        entityId: 'inst-2',
        before: { status: 'PENDING_APPROVAL' },
        after: { status: 'APPROVED' },
        actor: 'chair-1',
      },
    ]);
  });

  it('marks previous approved siblings as OBSOLETE with individual audit entries', async () => {
    const current = makeInstrument({ id: 'inst-2', version: 2 });
    const approved = makeInstrument({
      id: 'inst-2',
      version: 2,
      status: 'APPROVED',
      updatedBy: 'chair-1',
      updatedAt: APPROVED_AT,
    });
    const sibling = makeInstrument({
      id: 'inst-1',
      version: 1,
      status: 'APPROVED',
      sourceInstrumentId: null,
    });
    const obsoletedSibling = makeInstrument({
      id: 'inst-1',
      version: 1,
      status: 'OBSOLETE',
      sourceInstrumentId: null,
      updatedBy: 'chair-1',
      updatedAt: APPROVED_AT,
    });

    instrumentRepository.findByIdForUpdate.mockResolvedValue(current);
    instrumentRepository.transitionStatus
      .mockResolvedValueOnce(approved)
      .mockResolvedValueOnce(obsoletedSibling);
    instrumentRepository.listApprovedSiblings.mockResolvedValue([sibling]);

    await useCase.execute({ actorId: 'chair-1', instrumentId: 'inst-2' });

    expect(instrumentRepository.listApprovedSiblings).toHaveBeenCalledWith({
      courseOfferingId: 'offering-1',
      title: 'Rúbrica de Tesis II',
      excludeId: 'inst-2',
    });
    expect(auditLogger.events).toEqual([
      {
        action: 'STATE_CHANGE',
        entity: 'Instrument',
        entityId: 'inst-2',
        before: { status: 'PENDING_APPROVAL' },
        after: { status: 'APPROVED' },
        actor: 'chair-1',
      },
      {
        action: 'STATE_CHANGE',
        entity: 'Instrument',
        entityId: 'inst-1',
        before: { status: 'APPROVED' },
        after: { status: 'OBSOLETE' },
        actor: 'chair-1',
      },
    ]);
  });

  it('throws 409 InvalidInstrumentTransitionError when conditional transition misses', async () => {
    instrumentRepository.findByIdForUpdate.mockResolvedValue(makeInstrument());
    instrumentRepository.transitionStatus.mockResolvedValue(null);

    await expect(useCase.execute({ actorId: 'chair-1', instrumentId: 'inst-2' })).rejects.toThrow(
      InvalidInstrumentTransitionError,
    );
    expect(instrumentRepository.listApprovedSiblings).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('keeps an approved sibling that already has a measurement', async () => {
    const current = makeInstrument();
    const approved = makeInstrument({
      status: 'APPROVED',
      updatedBy: 'chair-1',
      updatedAt: APPROVED_AT,
    });
    const siblingWithMeasurement = makeInstrument({
      id: 'inst-1',
      version: 1,
      status: 'APPROVED',
      sourceInstrumentId: null,
    });

    instrumentRepository.findByIdForUpdate.mockResolvedValue(current);
    instrumentRepository.transitionStatus.mockResolvedValueOnce(approved);
    instrumentRepository.listApprovedSiblings.mockResolvedValue([siblingWithMeasurement]);
    courseMeasurementRepository.hasMeasurementForInstrument.mockResolvedValue(true);

    await useCase.execute({ actorId: 'chair-1', instrumentId: 'inst-2' });

    expect(courseMeasurementRepository.hasMeasurementForInstrument).toHaveBeenCalledWith('inst-1');
    expect(instrumentRepository.transitionStatus).toHaveBeenCalledTimes(1);
    expect(auditLogger.events).toHaveLength(1);
  });

  it('obsoletes siblings without measurements', async () => {
    const current = makeInstrument({ version: 3 });
    const approved = makeInstrument({
      version: 3,
      status: 'APPROVED',
      updatedBy: 'chair-1',
      updatedAt: APPROVED_AT,
    });
    const siblingWithMeasurement = makeInstrument({ id: 'inst-1', version: 1, status: 'APPROVED' });
    const siblingWithoutMeasurement = makeInstrument({
      id: 'inst-2-prev',
      version: 2,
      status: 'APPROVED',
    });
    const obsoletedSibling = makeInstrument({
      id: 'inst-2-prev',
      version: 2,
      status: 'OBSOLETE',
      updatedBy: 'chair-1',
      updatedAt: APPROVED_AT,
    });

    instrumentRepository.findByIdForUpdate.mockResolvedValue(current);
    instrumentRepository.transitionStatus
      .mockResolvedValueOnce(approved)
      .mockResolvedValueOnce(obsoletedSibling);
    instrumentRepository.listApprovedSiblings.mockResolvedValue([
      siblingWithMeasurement,
      siblingWithoutMeasurement,
    ]);
    courseMeasurementRepository.hasMeasurementForInstrument
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    await useCase.execute({ actorId: 'chair-1', instrumentId: 'inst-2' });

    expect(instrumentRepository.transitionStatus).toHaveBeenCalledTimes(2);
    expect(instrumentRepository.transitionStatus).toHaveBeenLastCalledWith({
      id: 'inst-2-prev',
      from: 'APPROVED',
      to: 'OBSOLETE',
      updatedBy: 'chair-1',
    });
  });
});
