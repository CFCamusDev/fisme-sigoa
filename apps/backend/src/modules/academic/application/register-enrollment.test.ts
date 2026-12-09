import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CourseOfferingView } from '../domain/entities/course-offering.js';
import type { Student } from '../domain/entities/student.js';
import { CourseOfferingNotFoundError } from '../domain/errors/course-offering-not-found-error.js';
import { StudentAlreadyEnrolledError } from '../domain/errors/student-already-enrolled-error.js';
import { StudentDniAlreadyExistsError } from '../domain/errors/student-dni-already-exists-error.js';
import type {
  CourseOfferingRepository,
  EnrollmentRepository,
  StudentRepository,
  StudyPlanPermissionChecker,
} from '../domain/ports/index.js';
import { RegisterEnrollmentUseCase } from './register-enrollment.js';

describe('RegisterEnrollmentUseCase', () => {
  let courseOfferingRepository: MockProxy<CourseOfferingRepository>;
  let studentRepository: MockProxy<StudentRepository>;
  let enrollmentRepository: MockProxy<EnrollmentRepository>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: MockProxy<AuditLogger>;
  let useCase: RegisterEnrollmentUseCase;

  const FIXED_NOW = new Date('2026-06-15T10:00:00.000Z');
  const OFFERING: CourseOfferingView = {
    id: 'off-1',
    course: { id: 'c-1', code: 'SI-101', name: 'Algoritmos', cycle: 1, credits: 4 },
    semester: { id: 'sem-1', code: '2026-I' },
    group: 'A',
    teacher: null,
    updatedAt: new Date('2026-06-01T10:00:00.000Z'),
  };
  const EXISTING_STUDENT: Student = {
    id: 'stu-1',
    code: 'TST-0001',
    fullName: 'Estudiante 1 Original',
    dni: '10000001',
    email: 'est1@example.test',
    createdBy: 'actor-0',
    updatedBy: null,
    createdAt: new Date('2026-06-01T10:00:00.000Z'),
    updatedAt: new Date('2026-06-01T10:00:00.000Z'),
  };

  beforeEach(() => {
    courseOfferingRepository = mock<CourseOfferingRepository>();
    studentRepository = mock<StudentRepository>();
    enrollmentRepository = mock<EnrollmentRepository>();
    permissionChecker = mock<StudyPlanPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = mock<AuditLogger>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    unitOfWork.run.mockImplementation(async (work) => work());
    courseOfferingRepository.findByIdForUpdate.mockResolvedValue(OFFERING);
    studentRepository.findByCode.mockResolvedValue(null);
    studentRepository.findByDnis.mockResolvedValue([]);
    enrollmentRepository.listStudentIdsByOffering.mockResolvedValue([]);
    auditLogger.log.mockResolvedValue(undefined);

    useCase = new RegisterEnrollmentUseCase({
      courseOfferingRepository,
      studentRepository,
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
        courseOfferingId: 'off-1',
        code: 'TST-0001',
        fullName: 'Estudiante 1 Prueba',
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(unitOfWork.run).not.toHaveBeenCalled();
  });

  it('throws CourseOfferingNotFoundError when offering does not exist', async () => {
    courseOfferingRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      useCase.execute({
        courseOfferingId: 'off-missing',
        code: 'TST-0001',
        fullName: 'Estudiante 1 Prueba',
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(CourseOfferingNotFoundError);
  });

  it('creates a new student and enrollment and audits without personal data', async () => {
    const newStudent: Student = {
      id: 'stu-new',
      code: 'TST-0002',
      fullName: 'Estudiante 2 Prueba',
      dni: '10000002',
      email: 'est2@example.test',
      createdBy: 'actor-1',
      updatedBy: null,
      createdAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
    };
    studentRepository.create.mockResolvedValue(newStudent);
    enrollmentRepository.create.mockResolvedValue({
      id: 'enr-2',
      courseOfferingId: 'off-1',
      student: { id: 'stu-new', code: 'TST-0002', fullName: 'Estudiante 2 Prueba' },
      status: 'ACTIVE',
      suggestedNotEvaluatedReason: null,
      updatedAt: FIXED_NOW,
    });

    const dto = await useCase.execute({
      courseOfferingId: 'off-1',
      code: ' tst-0002 ',
      fullName: 'Estudiante 2 Prueba',
      dni: '10000002',
      email: 'EST2@EXAMPLE.TEST',
      actorId: 'actor-1',
      ip: '127.0.0.1',
    });

    expect(studentRepository.create).toHaveBeenCalledWith({
      code: 'TST-0002',
      fullName: 'Estudiante 2 Prueba',
      dni: '10000002',
      email: 'est2@example.test',
      actorId: 'actor-1',
      now: FIXED_NOW,
    });
    expect(auditLogger.log).toHaveBeenCalledWith({
      action: 'CREATE',
      entity: 'Enrollment',
      entityId: 'enr-2',
      actor: 'actor-1',
      ip: '127.0.0.1',
      before: null,
      after: {
        id: 'enr-2',
        courseOfferingId: 'off-1',
        studentId: 'stu-new',
        status: 'ACTIVE',
        suggestedNotEvaluatedReason: null,
        studentCreated: true,
      },
    });
    expect(dto.student).toEqual({
      id: 'stu-new',
      code: 'TST-0002',
      fullName: 'Estudiante 2 Prueba',
    });
  });

  it('reuses an existing student by code without overwriting master data', async () => {
    studentRepository.findByCode.mockResolvedValue(EXISTING_STUDENT);
    enrollmentRepository.create.mockResolvedValue({
      id: 'enr-1',
      courseOfferingId: 'off-1',
      student: { id: 'stu-1', code: 'TST-0001', fullName: 'Estudiante 1 Original' },
      status: 'ACTIVE',
      suggestedNotEvaluatedReason: null,
      updatedAt: FIXED_NOW,
    });

    const dto = await useCase.execute({
      courseOfferingId: 'off-1',
      code: 'tst-0001',
      fullName: 'Otro Nombre',
      dni: '99999999',
      email: 'otro@example.test',
      actorId: 'actor-1',
    });

    expect(studentRepository.create).not.toHaveBeenCalled();
    expect(auditLogger.log).toHaveBeenCalledWith(
      expect.objectContaining({
        after: expect.objectContaining({ studentCreated: false }),
      }),
    );
    expect(dto.student.fullName).toBe('Estudiante 1 Original');
  });

  it('throws StudentAlreadyEnrolledError if student is already enrolled in the offering', async () => {
    studentRepository.findByCode.mockResolvedValue(EXISTING_STUDENT);
    enrollmentRepository.listStudentIdsByOffering.mockResolvedValue(['stu-1']);

    await expect(
      useCase.execute({
        courseOfferingId: 'off-1',
        code: 'TST-0001',
        fullName: 'Estudiante 1 Original',
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(StudentAlreadyEnrolledError);

    expect(enrollmentRepository.create).not.toHaveBeenCalled();
  });

  it('throws StudentDniAlreadyExistsError when DNI belongs to another student', async () => {
    studentRepository.findByDnis.mockResolvedValue([EXISTING_STUDENT]);

    await expect(
      useCase.execute({
        courseOfferingId: 'off-1',
        code: 'TST-9999',
        fullName: 'Estudiante Nuevo',
        dni: '10000001',
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(StudentDniAlreadyExistsError);

    expect(studentRepository.create).not.toHaveBeenCalled();
  });
});
