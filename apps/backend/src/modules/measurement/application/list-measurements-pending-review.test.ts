import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { CourseMeasurementRepository } from '../domain/ports/course-measurement-repository.js';
import type { MeasurementPermissionChecker } from '../domain/ports/measurement-permission-checker.js';
import { ListMeasurementsPendingReviewUseCase } from './list-measurements-pending-review.js';

describe('ListMeasurementsPendingReviewUseCase (HU-059, INC-2)', () => {
  let permissionChecker: MockProxy<MeasurementPermissionChecker>;
  let courseMeasurementRepository: MockProxy<CourseMeasurementRepository>;
  let useCase: ListMeasurementsPendingReviewUseCase;

  beforeEach(() => {
    permissionChecker = mock<MeasurementPermissionChecker>();
    courseMeasurementRepository = mock<CourseMeasurementRepository>();
    permissionChecker.assertAllowed.mockResolvedValue();
    useCase = new ListMeasurementsPendingReviewUseCase({
      permissionChecker,
      courseMeasurementRepository,
    });
  });

  it('lists only sent measurements without personal data', async () => {
    courseMeasurementRepository.listPendingReview.mockResolvedValue({
      items: [
        {
          id: 'meas-1',
          courseOfferingId: 'offering-1',
          instrumentId: 'inst-1',
          courseName: 'Ingeniería de Software',
          semesterCode: '2026-2',
          instrumentTitle: 'Rúbrica de proyecto',
          instrumentVersion: 2,
          submittedAt: new Date('2026-12-08T10:00:00.000Z'),
        },
      ],
      total: 1,
    });

    const result = await useCase.execute({ actorId: 'president-1', page: 1, pageSize: 20 });

    expect(result).toEqual({
      items: [
        {
          id: 'meas-1',
          courseOfferingId: 'offering-1',
          instrumentId: 'inst-1',
          courseName: 'Ingeniería de Software',
          semesterCode: '2026-2',
          instrumentTitle: 'Rúbrica de proyecto',
          instrumentVersion: 2,
          status: 'SENT',
          submittedAt: '2026-12-08T10:00:00.000Z',
        },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
    });
    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'president-1',
      permission: 'medicion.revisar',
      scope: 'GLOBAL',
    });
    expect(courseMeasurementRepository.listPendingReview).toHaveBeenCalledWith({
      page: 1,
      pageSize: 20,
    });
  });

  it('returns an empty page', async () => {
    courseMeasurementRepository.listPendingReview.mockResolvedValue({ items: [], total: 0 });

    const result = await useCase.execute({ actorId: 'president-1', page: 3, pageSize: 10 });

    expect(result).toEqual({ items: [], total: 0, page: 3, pageSize: 10 });
  });

  it('does not query anything when the permission is denied', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError());

    await expect(useCase.execute({ actorId: 'teacher-1', page: 1, pageSize: 20 })).rejects.toThrow(
      ForbiddenError,
    );

    expect(courseMeasurementRepository.listPendingReview).not.toHaveBeenCalled();
  });
});
