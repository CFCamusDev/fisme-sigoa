import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { InstrumentPermissionChecker } from '../domain/ports/instrument-permission-checker.js';
import type { InstrumentRepository } from '../domain/ports/instrument-repository.js';
import { ListPendingInstrumentsUseCase } from './list-pending-instruments.js';

describe('ListPendingInstrumentsUseCase (HU-057, INC-3)', () => {
  let instrumentRepository: MockProxy<InstrumentRepository>;
  let permissionChecker: MockProxy<InstrumentPermissionChecker>;
  let useCase: ListPendingInstrumentsUseCase;

  const NOW = new Date('2026-12-08T10:00:00Z');

  beforeEach(() => {
    instrumentRepository = mock<InstrumentRepository>();
    permissionChecker = mock<InstrumentPermissionChecker>();
    permissionChecker.assertAllowed.mockResolvedValue();

    useCase = new ListPendingInstrumentsUseCase({
      instrumentRepository,
      permissionChecker,
    });
  });

  it('checks GLOBAL permission before reading the repository', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(useCase.execute({ actorId: 'teacher-1', page: 1, pageSize: 20 })).rejects.toThrow(
      ForbiddenError,
    );
    expect(instrumentRepository.listPendingApproval).not.toHaveBeenCalled();
  });

  it('returns an empty paginated list when there are no pending instruments', async () => {
    instrumentRepository.listPendingApproval.mockResolvedValue({ items: [], total: 0 });

    const result = await useCase.execute({ actorId: 'chair-1', page: 1, pageSize: 20 });

    expect(result).toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
  });

  it('returns paginated pending instruments parsed with the shared schema', async () => {
    instrumentRepository.listPendingApproval.mockResolvedValue({
      items: [
        {
          id: 'inst-1',
          courseOfferingId: 'co-1',
          courseName: 'Tesis II',
          semesterCode: '2026-2',
          type: 'RUBRIC',
          title: 'Rúbrica final',
          version: 1,
          status: 'PENDING_APPROVAL',
          maxScore: 20,
          criteriaCount: 4,
          updatedAt: NOW,
        },
      ],
      total: 3,
    });

    const result = await useCase.execute({ actorId: 'chair-1', page: 2, pageSize: 1 });

    expect(instrumentRepository.listPendingApproval).toHaveBeenCalledWith({
      page: 2,
      pageSize: 1,
    });
    expect(result).toEqual({
      items: [
        {
          id: 'inst-1',
          courseOfferingId: 'co-1',
          courseName: 'Tesis II',
          semesterCode: '2026-2',
          type: 'RUBRIC',
          title: 'Rúbrica final',
          version: 1,
          status: 'PENDING_APPROVAL',
          maxScore: 20,
          criteriaCount: 4,
          updatedAt: NOW.toISOString(),
        },
      ],
      total: 3,
      page: 2,
      pageSize: 1,
    });
  });
});
