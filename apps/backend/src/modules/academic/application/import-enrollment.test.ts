import { ENROLLMENT_IMPORT_MAX_FILE_BYTES } from '@sigoa/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { mock, type MockProxy } from 'vitest-mock-extended';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import { ForbiddenError } from '../../../shared/errors/app-error.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import type { CourseOfferingView } from '../domain/entities/course-offering.js';
import type { Student } from '../domain/entities/student.js';
import {
  CourseOfferingNotFoundError,
  InvalidImportFileError,
  NothingToImportError,
} from '../domain/errors/index.js';
import type {
  CourseOfferingRepository,
  EnrollmentImportFileReader,
  EnrollmentRepository,
  StudentRepository,
  StudyPlanPermissionChecker,
} from '../domain/ports/index.js';
import { buildEnrollmentDto } from './enrollment-dto.js';
import { ImportEnrollmentUseCase } from './import-enrollment.js';

describe('ImportEnrollmentUseCase', () => {
  let courseOfferingRepository: MockProxy<CourseOfferingRepository>;
  let studentRepository: MockProxy<StudentRepository>;
  let enrollmentRepository: MockProxy<EnrollmentRepository>;
  let fileReader: MockProxy<EnrollmentImportFileReader>;
  let permissionChecker: MockProxy<StudyPlanPermissionChecker>;
  let unitOfWork: MockProxy<UnitOfWork>;
  let auditLogger: MockProxy<AuditLogger>;
  let useCase: ImportEnrollmentUseCase;

  const FIXED_NOW = new Date('2026-06-10T10:00:00.000Z');
  const VALID_BUFFER = Buffer.from('PK\x03\x04dummy-xlsx');
  const COURSE_OFFERING: CourseOfferingView = {
    id: 'off-1',
    course: { id: 'course-1', code: 'SI-101', name: 'Algoritmos', cycle: 1, credits: 4 },
    semester: { id: 'sem-1', code: '2026-I' },
    group: 'A',
    teacher: null,
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };
  const EXISTING_STUDENT: Student = {
    id: 'stu-1',
    code: 'TST-0001',
    fullName: 'Estudiante 1 Prueba',
    dni: '10000001',
    email: 'est1@example.test',
    createdBy: 'actor-0',
    updatedBy: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  };

  beforeEach(() => {
    courseOfferingRepository = mock<CourseOfferingRepository>();
    studentRepository = mock<StudentRepository>();
    enrollmentRepository = mock<EnrollmentRepository>();
    fileReader = mock<EnrollmentImportFileReader>();
    permissionChecker = mock<StudyPlanPermissionChecker>();
    unitOfWork = mock<UnitOfWork>();
    auditLogger = mock<AuditLogger>();

    permissionChecker.assertAllowed.mockResolvedValue(undefined);
    unitOfWork.run.mockImplementation(async (work) => work());
    courseOfferingRepository.findByIdForUpdate.mockResolvedValue(COURSE_OFFERING);
    studentRepository.findByCodes.mockResolvedValue([EXISTING_STUDENT]);
    studentRepository.findByDnis.mockResolvedValue([]);
    enrollmentRepository.listStudentIdsByOffering.mockResolvedValue([]);
    studentRepository.createManyIgnoringDuplicates.mockResolvedValue(1);
    enrollmentRepository.createMany.mockResolvedValue(2);
    auditLogger.log.mockResolvedValue(undefined);

    fileReader.read.mockResolvedValue([
      {
        rowNumber: 2,
        code: 'tst-0001',
        fullName: 'Estudiante 1 Prueba',
        dni: null,
        email: null,
      },
      {
        rowNumber: 3,
        code: 'tst-0002',
        fullName: 'Estudiante 2 Prueba',
        dni: '10000002',
        email: 'est2@example.test',
      },
    ]);

    useCase = new ImportEnrollmentUseCase({
      courseOfferingRepository,
      studentRepository,
      enrollmentRepository,
      fileReader,
      permissionChecker,
      unitOfWork,
      auditLogger,
      clock: () => FIXED_NOW,
    });
  });

  it('rejects callers without academico.importar permission before reading the file', async () => {
    permissionChecker.assertAllowed.mockRejectedValue(new ForbiddenError('Sin permiso'));

    await expect(
      useCase.execute({
        courseOfferingId: 'off-1',
        mode: 'preview',
        buffer: VALID_BUFFER,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(ForbiddenError);

    expect(fileReader.read).not.toHaveBeenCalled();
    expect(unitOfWork.run).not.toHaveBeenCalled();
  });

  it('rejects empty or oversized files with InvalidImportFileError', async () => {
    await expect(
      useCase.execute({
        courseOfferingId: 'off-1',
        mode: 'preview',
        buffer: Buffer.alloc(0),
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(InvalidImportFileError);

    await expect(
      useCase.execute({
        courseOfferingId: 'off-1',
        mode: 'confirm',
        buffer: Buffer.alloc(ENROLLMENT_IMPORT_MAX_FILE_BYTES + 1),
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(InvalidImportFileError);
  });

  it('throws CourseOfferingNotFoundError when the course offering does not exist', async () => {
    courseOfferingRepository.findByIdForUpdate.mockResolvedValue(null);

    await expect(
      useCase.execute({
        courseOfferingId: 'off-missing',
        mode: 'preview',
        buffer: VALID_BUFFER,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(CourseOfferingNotFoundError);
  });

  it('previews valid rows without writing or auditing and omits personal data', async () => {
    const result = await useCase.execute({
      courseOfferingId: 'off-1',
      mode: 'preview',
      buffer: VALID_BUFFER,
      actorId: 'actor-1',
    });

    expect(permissionChecker.assertAllowed).toHaveBeenCalledWith({
      actorId: 'actor-1',
      permission: 'academico.importar',
      scope: 'GLOBAL',
    });
    expect(studentRepository.createManyIgnoringDuplicates).not.toHaveBeenCalled();
    expect(enrollmentRepository.createMany).not.toHaveBeenCalled();
    expect(auditLogger.log).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      mode: 'preview',
      validCount: 2,
      invalidCount: 0,
      importedCount: 0,
      createdStudentsCount: 1,
      reusedStudentsCount: 1,
    });
    expect(result.rows[1]).not.toHaveProperty('dni');
    expect(result.rows[1]).not.toHaveProperty('email');
  });

  it('creates new students and reuses existing ones by code and audits only counts', async () => {
    const newStudent: Student = {
      id: 'stu-2',
      code: 'TST-0002',
      fullName: 'Estudiante 2 Prueba',
      dni: '10000002',
      email: 'est2@example.test',
      createdBy: 'actor-1',
      updatedBy: null,
      createdAt: FIXED_NOW,
      updatedAt: FIXED_NOW,
    };

    studentRepository.findByCodes
      .mockResolvedValueOnce([EXISTING_STUDENT])
      .mockResolvedValueOnce([EXISTING_STUDENT, newStudent]);

    const result = await useCase.execute({
      courseOfferingId: 'off-1',
      mode: 'confirm',
      buffer: VALID_BUFFER,
      actorId: 'actor-1',
      ip: '127.0.0.1',
    });

    expect(studentRepository.createManyIgnoringDuplicates).toHaveBeenCalledWith([
      {
        code: 'TST-0002',
        fullName: 'Estudiante 2 Prueba',
        dni: '10000002',
        email: 'est2@example.test',
        actorId: 'actor-1',
        now: FIXED_NOW,
      },
    ]);
    expect(enrollmentRepository.createMany).toHaveBeenCalledWith([
      {
        courseOfferingId: 'off-1',
        studentId: 'stu-1',
        status: 'ACTIVE',
        actorId: 'actor-1',
        now: FIXED_NOW,
      },
      {
        courseOfferingId: 'off-1',
        studentId: 'stu-2',
        status: 'ACTIVE',
        actorId: 'actor-1',
        now: FIXED_NOW,
      },
    ]);
    expect(auditLogger.log).toHaveBeenCalledWith({
      action: 'CREATE',
      entity: 'EnrollmentImport',
      entityId: 'off-1',
      actor: 'actor-1',
      ip: '127.0.0.1',
      before: null,
      after: {
        courseOfferingId: 'off-1',
        totalRows: 2,
        importedCount: 2,
        createdStudentsCount: 1,
        reusedStudentsCount: 1,
        invalidCount: 0,
      },
    });
    expect(result).toMatchObject({
      mode: 'confirm',
      validCount: 2,
      invalidCount: 0,
      importedCount: 2,
      createdStudentsCount: 1,
      reusedStudentsCount: 1,
    });
  });

  it('throws NothingToImportError when confirming a file with no valid rows', async () => {
    enrollmentRepository.listStudentIdsByOffering.mockResolvedValue(['stu-1']);
    fileReader.read.mockResolvedValue([
      {
        rowNumber: 2,
        code: 'TST-0001',
        fullName: 'Estudiante 1 Prueba',
        dni: null,
        email: null,
      },
    ]);

    await expect(
      useCase.execute({
        courseOfferingId: 'off-1',
        mode: 'confirm',
        buffer: VALID_BUFFER,
        actorId: 'actor-1',
      }),
    ).rejects.toThrow(NothingToImportError);

    expect(studentRepository.createManyIgnoringDuplicates).not.toHaveBeenCalled();
    expect(enrollmentRepository.createMany).not.toHaveBeenCalled();
  });

  it('builds enrollment DTO without personal data and includes suggestedNotEvaluatedReason', () => {
    const dto = buildEnrollmentDto({
      id: 'enr-1',
      courseOfferingId: 'off-1',
      student: { id: 'stu-1', code: 'TST-0001', fullName: 'Estudiante 1 Prueba' },
      status: 'DISABLED',
      suggestedNotEvaluatedReason: 'DISABLED',
      updatedAt: FIXED_NOW,
    });

    expect(dto).toEqual({
      id: 'enr-1',
      courseOfferingId: 'off-1',
      student: { id: 'stu-1', code: 'TST-0001', fullName: 'Estudiante 1 Prueba' },
      status: 'DISABLED',
      suggestedNotEvaluatedReason: 'DISABLED',
      updatedAt: FIXED_NOW.toISOString(),
    });
  });
});
