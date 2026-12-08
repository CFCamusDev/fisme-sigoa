import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CourseMeasurement } from '../domain/entities/course-measurement.js';
import {
  CourseMeasurementNotFoundError,
  InvalidReturnObservationsError,
  MeasurementInvalidTransitionError,
} from '../domain/errors/measurement-errors.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import { ReturnMeasurementUseCase } from './return-measurement.js';

describe('ReturnMeasurementUseCase (HU-059, T-059-14)', () => {
  let permissionChecker: MockProxy<MeasurementPermissionChecker>;
  let courseMeasurementRepository: MockProxy<CourseMeasurementRepository>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: ReturnMeasurementUseCase;

  const NOW = new Date('2026-12-08T10:00:00Z');

  function makeMeasurement(overrides: Partial<CourseMeasurement> = {}): CourseMeasurement {
    return {
      id: 'meas-1',
      courseOfferingId: 'offering-1',
      instrumentId: 'inst-1',
      status: 'SENT',
      observations: null,
      parametersUsed: null,
      submittedAt: NOW,
      reviewedAt: null,
      createdBy: 'teacher-1',
      updatedBy: 'teacher-1',
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    };
  }

  beforeEach(() => {
    permissionChecker = mock<MeasurementPermissionChecker>();
    courseMeasurementRepository = mock<CourseMeasurementRepository>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = new InMemoryAuditLogger();

    unitOfWork.run.mockImplementation(async (work) => work());
    permissionChecker.assertAllowed.mockResolvedValue();
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValue(makeMeasurement());
    courseMeasurementRepository.transition.mockImplementation(async (input) =>
      makeMeasurement({
        status: input.to,
        observations: input.observations ?? null,
        updatedBy: input.actorId,
      }),
    );

    useCase = new ReturnMeasurementUseCase({
      permissionChecker,
      courseMeasurementRepository,
      unitOfWork,
      auditLogger,
    });
  });

  it('moves back to in progress and keeps the observations', async () => {
    const result = await useCase.execute({
      measurementId: 'meas-1',
      observations: '  Revisar el criterio 2  ',
      actorId: 'president-1',
    });

    expect(result).toMatchObject({
      id: 'meas-1',
      status: 'IN_PROGRESS',
      observations: 'Revisar el criterio 2',
    });
    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'president-1',
      permission: 'medicion.devolver',
      scope: 'GLOBAL',
    });
    expect(courseMeasurementRepository.transition).toHaveBeenCalledWith({
      id: 'meas-1',
      from: 'SENT',
      to: 'IN_PROGRESS',
      actorId: 'president-1',
      observations: 'Revisar el criterio 2',
    });
    expect(auditLogger.events[0]).toMatchObject({
      action: 'STATE_CHANGE',
      entity: 'CourseMeasurement',
      entityId: 'meas-1',
      before: { status: 'SENT' },
      after: { status: 'IN_PROGRESS', observations: 'Revisar el criterio 2' },
    });
  });

  it('requires observations before touching the measurement', async () => {
    await expect(
      useCase.execute({ measurementId: 'meas-1', observations: '   ', actorId: 'president-1' }),
    ).rejects.toThrow(InvalidReturnObservationsError);

    expect(courseMeasurementRepository.findByIdForUpdate).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('rejects a measurement that was not sent', async () => {
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValue(
      makeMeasurement({ status: 'REVIEWED' }),
    );

    await expect(
      useCase.execute({
        measurementId: 'meas-1',
        observations: 'Corregir',
        actorId: 'president-1',
      }),
    ).rejects.toThrow(MeasurementInvalidTransitionError);

    expect(courseMeasurementRepository.transition).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('fails with not found when the measurement is missing', async () => {
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      useCase.execute({
        measurementId: 'meas-x',
        observations: 'Corregir',
        actorId: 'president-1',
      }),
    ).rejects.toThrow(CourseMeasurementNotFoundError);
  });

  it('does not change anything when the permission is denied', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({ measurementId: 'meas-1', observations: 'Corregir', actorId: 'teacher-1' }),
    ).rejects.toThrow(ForbiddenError);

    expect(courseMeasurementRepository.findByIdForUpdate).not.toHaveBeenCalled();
    expect(courseMeasurementRepository.transition).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });
});
