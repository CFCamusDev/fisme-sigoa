import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { InMemoryAuditLogger } from '../../../shared/audit/in-memory-audit-logger.js';
import { ConflictError, ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CourseMeasurement } from '../domain/entities/course-measurement.js';
import {
  CourseMeasurementNotFoundError,
  MeasurementInvalidTransitionError,
} from '../domain/errors/measurement-errors.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { InstrumentCourseReader } from '../domain/ports/instrument-course-reader.js';
import type { MeasurementParametersReader } from '../domain/ports/measurement-parameters-reader.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import { ReviewMeasurementUseCase } from './review-measurement.js';

describe('ReviewMeasurementUseCase (HU-059, T-059-15)', () => {
  let permissionChecker: MockProxy<MeasurementPermissionChecker>;
  let courseMeasurementRepository: MockProxy<CourseMeasurementRepository>;
  let courseReader: MockProxy<InstrumentCourseReader>;
  let parametersReader: MockProxy<MeasurementParametersReader>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: InMemoryAuditLogger;
  let useCase: ReviewMeasurementUseCase;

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
    courseReader = mock<InstrumentCourseReader>();
    parametersReader = mock<MeasurementParametersReader>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = new InMemoryAuditLogger();

    unitOfWork.run.mockImplementation(async (work) => work());
    permissionChecker.assertAllowed.mockResolvedValue();
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValue(makeMeasurement());
    courseMeasurementRepository.transition.mockImplementation(async (input) =>
      makeMeasurement({
        status: input.to,
        parametersUsed: input.parametersUsed ?? null,
        reviewedAt: input.reviewedAt ?? null,
        updatedBy: input.actorId,
      }),
    );
    courseReader.findCourseOffering.mockResolvedValue({
      id: 'offering-1',
      courseId: 'course-1',
      courseName: 'Ingeniería',
      semesterId: 'sem-1',
      semesterCode: '2026-2',
      teacherId: 'teacher-1',
    });
    parametersReader.resolveAll.mockResolvedValue({ UMBRAL_LOGRADO: 14, META_AG: 70 });

    useCase = new ReviewMeasurementUseCase({
      permissionChecker,
      courseMeasurementRepository,
      courseReader,
      parametersReader,
      unitOfWork,
      auditLogger,
      clock: () => NOW,
    });
  });

  it('stores the parameters snapshot of the semester', async () => {
    const result = await useCase.execute({ measurementId: 'meas-1', actorId: 'president-1' });

    expect(parametersReader.resolveAll).toHaveBeenCalledWith('2026-2');
    expect(result).toMatchObject({
      status: 'REVIEWED',
      reviewedAt: NOW.toISOString(),
      parametersUsed: { META_AG: 70, UMBRAL_LOGRADO: 14 },
    });
    expect(courseMeasurementRepository.transition).toHaveBeenCalledWith({
      id: 'meas-1',
      from: 'SENT',
      to: 'REVIEWED',
      actorId: 'president-1',
      parametersUsed: { META_AG: 70, UMBRAL_LOGRADO: 14 },
      reviewedAt: NOW,
    });
    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'president-1',
      permission: 'medicion.revisar',
      scope: 'GLOBAL',
    });
    expect(auditLogger.events[0]).toMatchObject({
      action: 'STATE_CHANGE',
      entity: 'CourseMeasurement',
      entityId: 'meas-1',
      before: { status: 'SENT' },
      after: { status: 'REVIEWED', parametersSnapshot: true },
    });
  });

  it('rejects a measurement that was not sent', async () => {
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValue(
      makeMeasurement({ status: 'IN_PROGRESS' }),
    );

    await expect(
      useCase.execute({ measurementId: 'meas-1', actorId: 'president-1' }),
    ).rejects.toThrow(MeasurementInvalidTransitionError);

    expect(parametersReader.resolveAll).not.toHaveBeenCalled();
    expect(courseMeasurementRepository.transition).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('propagates a semester without configured parameters and changes nothing', async () => {
    parametersReader.resolveAll.mockRejectedValue(new ConflictError('Parámetro no configurado'));

    await expect(
      useCase.execute({ measurementId: 'meas-1', actorId: 'president-1' }),
    ).rejects.toThrow(ConflictError);

    expect(courseMeasurementRepository.transition).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });

  it('fails with not found when the measurement is missing', async () => {
    courseMeasurementRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      useCase.execute({ measurementId: 'meas-x', actorId: 'president-1' }),
    ).rejects.toThrow(CourseMeasurementNotFoundError);
  });

  it('does not change anything when the permission is denied', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(
      useCase.execute({ measurementId: 'meas-1', actorId: 'teacher-1' }),
    ).rejects.toThrow(ForbiddenError);

    expect(courseMeasurementRepository.findByIdForUpdate).not.toHaveBeenCalled();
    expect(courseMeasurementRepository.transition).not.toHaveBeenCalled();
    expect(auditLogger.events).toHaveLength(0);
  });
});
