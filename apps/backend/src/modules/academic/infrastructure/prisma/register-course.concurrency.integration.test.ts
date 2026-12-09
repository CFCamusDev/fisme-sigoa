import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { RegisterCourseUseCase } from '../../application/register-course.js';
import { CourseCodeAlreadyExistsError } from '../../domain/errors/course-code-already-exists-error.js';
import type { StudyPlanPermissionChecker } from '../../domain/ports/study-plan-permission-checker.js';
import { PrismaCourseRepository } from './prisma-course-repository.js';
import { PrismaStudyPlanRepository } from './prisma-study-plan-repository.js';

const ALLOW_ALL: StudyPlanPermissionChecker = {
  async assertAllowed() {
    // Permitido en pruebas de concurrencia del caso de uso.
  },
};

describe('RegisterCourseUseCase concurrency (PostgreSQL real)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('stores exactly one course under concurrent registrations with the same code', async () => {
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-course-concurrency',
    });

    const useCase = new RegisterCourseUseCase({
      studyPlanRepository: new PrismaStudyPlanRepository(uow),
      courseRepository: new PrismaCourseRepository(uow),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    const batchSize = 6;

    for (let round = 0; round < 3; round += 1) {
      const code = `SI-${100 + round}`;
      const results = await Promise.allSettled(
        Array.from({ length: batchSize }, (_, index) =>
          useCase.execute({
            studyPlanId,
            cycle: 1,
            code: index % 2 === 0 ? code : code.toLowerCase(),
            name: `Curso ${code}`,
            credits: 4,
            actorId: `actor-round-${round}`,
          }),
        ),
      );

      const fulfilled = results.filter((result) => result.status === 'fulfilled');
      const rejected = results.filter(
        (result): result is PromiseRejectedResult => result.status === 'rejected',
      );

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(batchSize - 1);
      for (const failure of rejected) {
        expect(failure.reason).toBeInstanceOf(CourseCodeAlreadyExistsError);
      }

      const persistedCount = await prisma.course.count({
        where: { studyPlanId, code },
      });
      expect(persistedCount).toBe(1);
    }
  }, 5_000);
});
