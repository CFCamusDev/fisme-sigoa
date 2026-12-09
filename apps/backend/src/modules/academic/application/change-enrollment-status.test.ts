import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { EnrollmentView } from '../domain/entities/enrollment.js';
import { EnrollmentNotFoundError } from '../domain/errors/enrollment-not-found-error.js';
import type { EnrollmentRepository, StudyPlanPermissionChecker } from '../domain/ports/index.js';
import { ChangeEnrollmentStatusUseCase } from './change-enrollment-status.js';

describe('ChangeEnrollmentStatusUseCase', () => {
  let enrollmentRepository: MockProxy<EnrollmentRepository>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: MockProxy<AuditLogger>;
  let useCase: ChangeEnrollmentStatusUseCase;

  const FIXED_NOW = new Date('2026-06-15T10:00:00.000Z');
  const ACTIVE_ENROLLMENT: EnrollmentView = {
    id: 'enr-1',
    courseOfferingId: 'off-1',
    student: {
      id: 'stu-1',
      code: 'TST-0001',
      fullName: 'Estudiante 1 Prueba',
    },
    status: 'ACTIVE',
    suggestedNotEvaluatedReason: null,
    updatedAt: new Date('2026-06-01T10:00:00.000Z'),
  };

  beforeEach(() => {
    enrollmentRepository = mock<EnrollmentRepository>();
    permissionChecker = mock<StudyPlanPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = mock<AuditLogger>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    unitOfWork.run.mockImplementation(async (work) => work());
    enrollmentRepository.findByIdForUpdate.mockResolvedValue(ACTIVE_ENROLLMENT);
    auditLogger.log.mockResolvedValue(undefined);

    useCase = new ChangeEnrollmentStatusUseCase({
      enrollmentRepository,
      permissionChecker,
      unitOfWork,
      auditLogger,
      clock: () => FIXED_NOW,
    });
  });

  it('rejects callers without academico.editar permission', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(
      useCase.execute({
        enrollmentId: 'enr-1',
        status: 'DISABLED',
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(unitOfWork.run).not.toHaveBeenCalled();
  });

  it('throws EnrollmentNotFoundError when enrollment does not exist', async () => {
    enrollmentRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      useCase.execute({
        enrollmentId: 'enr-missing',
        status: 'DISABLED',
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(EnrollmentNotFoundError);
  });

  it('disables the enrollment and audits before and after', async () => {
    const disabledEnrollment: EnrollmentView = {
      ...ACTIVE_ENROLLMENT,
      status: 'DISABLED',
      suggestedNotEvaluatedReason: 'DISABLED',
      updatedAt: FIXED_NOW,
    };
    enrollmentRepository.updateStatus.mockResolvedValue(disabledEnrollment);

    const result = await useCase.execute({
      enrollmentId: 'enr-1',
      status: 'DISABLED',
      actorId: 'actor-1',
      ip: '127.0.0.1',
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'academico.editar',
      scope: 'GLOBAL',
    });
    expect(enrollmentRepository.updateStatus).toHaveBeenCalledWith({
      id: 'enr-1',
      status: 'DISABLED',
      actorId: 'actor-1',
      now: FIXED_NOW,
    });
    expect(auditLogger.log).toHaveBeenCalledWith({
      action: 'UPDATE',
      entity: 'Enrollment',
      entityId: 'enr-1',
      actor: 'actor-1',
      ip: '127.0.0.1',
      before: {
        id: 'enr-1',
        courseOfferingId: 'off-1',
        studentId: 'stu-1',
        status: 'ACTIVE',
        suggestedNotEvaluatedReason: null,
      },
      after: {
        id: 'enr-1',
        courseOfferingId: 'off-1',
        studentId: 'stu-1',
        status: 'DISABLED',
        suggestedNotEvaluatedReason: 'DISABLED',
      },
    });
    expect(result).toEqual({
      id: 'enr-1',
      courseOfferingId: 'off-1',
      student: { id: 'stu-1', code: 'TST-0001', fullName: 'Estudiante 1 Prueba' },
      status: 'DISABLED',
      suggestedNotEvaluatedReason: 'DISABLED',
      updatedAt: FIXED_NOW.toISOString(),
    });
  });

  it('re-enables a disabled enrollment and clears suggested reason', async () => {
    const disabledEnrollment: EnrollmentView = {
      ...ACTIVE_ENROLLMENT,
      status: 'DISABLED',
      suggestedNotEvaluatedReason: 'DISABLED',
    };
    const reEnabledEnrollment: EnrollmentView = {
      ...ACTIVE_ENROLLMENT,
      status: 'ACTIVE',
      suggestedNotEvaluatedReason: null,
      updatedAt: FIXED_NOW,
    };
    enrollmentRepository.findByIdForUpdate.mockResolvedValue(disabledEnrollment);
    enrollmentRepository.updateStatus.mockResolvedValue(reEnabledEnrollment);

    const result = await useCase.execute({
      enrollmentId: 'enr-1',
      status: 'ACTIVE',
      actorId: 'actor-1',
    });

    expect(result.status).toBe('ACTIVE');
    expect(result.suggestedNotEvaluatedReason).toBeNull();
    expect(auditLogger.log).toHaveBeenCalledTimes(1);
  });

  it('returns current DTO without writing or auditing when status is unchanged', async () => {
    const result = await useCase.execute({
      enrollmentId: 'enr-1',
      status: 'ACTIVE',
      actorId: 'actor-1',
    });

    expect(enrollmentRepository.updateStatus).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
    expect(result.status).toBe('ACTIVE');
    expect(result.suggestedNotEvaluatedReason).toBeNull();
  });
});
