import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseOfferingFixture } from '../../../../test/factories/course-offerings.js';
import { RegisterEnrollmentUseCase } from '../../application/register-enrollment.js';
import { StudentAlreadyEnrolledError } from '../../domain/errors/student-already-enrolled-error.js';
import type { StudyPlanPermissionChecker } from '../../domain/ports/study-plan-permission-checker.js';
import { PrismaCourseOfferingRepository } from './prisma-course-offering-repository.js';
import { PrismaEnrollmentRepository } from './prisma-enrollment-repository.js';
import { PrismaStudentRepository } from './prisma-student-repository.js';

const ALLOW_ALL: StudyPlanPermissionChecker = {
  async assertAllowed() {
    // Permitido en pruebas de concurrencia del caso de uso.
  },
};

describe('RegisterEnrollmentUseCase concurrency (PostgreSQL real)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('registers the same student exactly once under simultaneous requests', async () => {
    const offering = await createCourseOfferingFixture(prisma);

    const useCase = new RegisterEnrollmentUseCase({
      courseOfferingRepository: new PrismaCourseOfferingRepository(uow),
      studentRepository: new PrismaStudentRepository(uow),
      enrollmentRepository: new PrismaEnrollmentRepository(uow),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    for (let round = 0; round < 3; round += 1) {
      const code = `REG-${round + 101}`;
      const results = await Promise.allSettled(
        Array.from({ length: 5 }, (_, idx) =>
          useCase.execute({
            courseOfferingId: offering.courseOfferingId,
            code,
            fullName: `Estudiante ${code} Prueba`,
            actorId: `actor-reg-${round}-${idx}`,
          }),
        ),
      );

      const fulfilled = results.filter((result) => result.status === 'fulfilled');
      const rejected = results.filter(
        (result): result is PromiseRejectedResult => result.status === 'rejected',
      );

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(4);
      for (const failure of rejected) {
        expect(failure.reason).toBeInstanceOf(StudentAlreadyEnrolledError);
      }

      const enrollmentCount = await prisma.enrollment.count({
        where: {
          courseOfferingId: offering.courseOfferingId,
          student: { code },
        },
      });
      expect(enrollmentCount).toBe(1);
    }

    const auditCount = await prisma.auditLog.count({
      where: {
        entity: 'Enrollment',
        action: 'CREATE',
      },
    });
    expect(auditCount).toBe(3);
  }, 5_000);
});
