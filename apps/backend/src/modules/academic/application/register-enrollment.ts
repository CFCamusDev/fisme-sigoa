import type { EnrollmentDto } from '@sigoa/shared';
import type { AuditLogger } from '../../../shared/audit/audit-logger.js';
import type { UnitOfWork } from '../../../shared/unit-of-work/unit-of-work.js';
import { CourseOfferingNotFoundError } from '../domain/errors/course-offering-not-found-error.js';
import { StudentAlreadyEnrolledError } from '../domain/errors/student-already-enrolled-error.js';
import { StudentDniAlreadyExistsError } from '../domain/errors/student-dni-already-exists-error.js';
import { normalizeStudentCode } from '../domain/policies/student-code.js';
import type {
  CourseOfferingRepository,
  EnrollmentRepository,
  StudentRepository,
  StudyPlanPermissionChecker,
} from '../domain/ports/index.js';
import { buildEnrollmentDto, snapshotEnrollment } from './enrollment-dto.js';
import type { RegisterEnrollmentCommand } from './register-enrollment.types.js';

export interface RegisterEnrollmentDependencies {
  readonly courseOfferingRepository: CourseOfferingRepository;
  readonly studentRepository: StudentRepository;
  readonly enrollmentRepository: EnrollmentRepository;
  readonly permissionChecker: StudyPlanPermissionChecker;
  readonly unitOfWork: UnitOfWork;
  readonly auditLogger: AuditLogger;
  readonly clock?: () => Date;
}

/**
 * Registers a single student enrollment in a course offering, creating the student if missing or
 * reusing an existing student by code without overwriting master data (HU-052, INC-2, RF-052).
 */
export class RegisterEnrollmentUseCase {
  private readonly clock: () => Date;

  constructor(private readonly deps: RegisterEnrollmentDependencies) {
    this.clock = deps.clock ?? (() => new Date());
  }

  async execute(command: RegisterEnrollmentCommand): Promise<EnrollmentDto> {
    await this.deps.permissionChecker.assertAllowed({
      actorId: command.actorId,
      permission: 'academico.editar',
      scope: 'GLOBAL',
    });

    const normalizedCode = normalizeStudentCode(command.code);
    const trimmedName = command.fullName.trim();
    const trimmedDni =
      command.dni !== undefined && command.dni !== null && command.dni.trim() !== ''
        ? command.dni.trim()
        : null;
    const trimmedEmail =
      command.email !== undefined && command.email !== null && command.email.trim() !== ''
        ? command.email.trim().toLowerCase()
        : null;

    return await this.deps.unitOfWork.run(async () => {
      const offering = await this.deps.courseOfferingRepository.findByIdForUpdate(
        command.courseOfferingId,
      );
      if (!offering) {
        throw new CourseOfferingNotFoundError(command.courseOfferingId);
      }

      const now = this.clock();
      let student = await this.deps.studentRepository.findByCode(normalizedCode);
      let studentCreated = false;

      if (student) {
        const enrolledIds = await this.deps.enrollmentRepository.listStudentIdsByOffering(
          offering.id,
        );
        if (enrolledIds.includes(student.id)) {
          throw new StudentAlreadyEnrolledError();
        }
      } else {
        if (trimmedDni !== null) {
          const existingByDni = await this.deps.studentRepository.findByDnis([trimmedDni]);
          if (existingByDni.length > 0) {
            throw new StudentDniAlreadyExistsError();
          }
        }

        student = await this.deps.studentRepository.create({
          code: normalizedCode,
          fullName: trimmedName,
          dni: trimmedDni,
          email: trimmedEmail,
          actorId: command.actorId,
          now,
        });
        studentCreated = true;
      }

      const created = await this.deps.enrollmentRepository.create({
        courseOfferingId: offering.id,
        studentId: student.id,
        status: 'ACTIVE',
        actorId: command.actorId,
        now,
      });

      await this.deps.auditLogger.log({
        action: 'CREATE',
        entity: 'Enrollment',
        entityId: created.id,
        actor: command.actorId,
        ip: command.ip ?? undefined,
        before: null,
        after: {
          ...snapshotEnrollment(created),
          studentCreated,
        },
      });

      return buildEnrollmentDto(created);
    });
  }
}
