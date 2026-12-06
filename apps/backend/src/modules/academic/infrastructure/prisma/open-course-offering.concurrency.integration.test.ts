import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { createSemesterFixture } from '../../../../test/factories/semesters.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { OpenCourseOfferingUseCase } from '../../application/open-course-offering.js';
import { CourseOfferingAlreadyExistsError } from '../../domain/errors/course-offering-already-exists-error.js';
import type { StudyPlanPermissionChecker } from '../../domain/ports/study-plan-permission-checker.js';
import { PrismaCourseOfferingRepository } from './prisma-course-offering-repository.js';
import { PrismaCourseRepository } from './prisma-course-repository.js';
import { PrismaSemesterReader } from './prisma-semester-reader.js';
import { PrismaTeacherDirectory } from './prisma-teacher-directory.js';

const ALLOW_ALL: StudyPlanPermissionChecker = {
  async assertAllowed() {
    // Permitido en pruebas de concurrencia del caso de uso.
  },
};

describe('OpenCourseOfferingUseCase concurrency (PostgreSQL real)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('creates exactly one offering under simultaneous requests for the same course semester and group', async () => {
    const { studyPlanId } = await createStudyPlanFixture(prisma, {
      programId: 'prog-offering-concurrency',
    });
    const { courseId } = await createCourseFixture(prisma, {
      studyPlanId,
      code: 'SI-301',
      name: 'Gobierno de TI',
    });
    const { semesterId } = await createSemesterFixture(prisma, { code: '2026-II' });

    const useCase = new OpenCourseOfferingUseCase({
      courseRepository: new PrismaCourseRepository(uow),
      semesterReader: new PrismaSemesterReader(uow),
      teacherDirectory: new PrismaTeacherDirectory(uow),
      courseOfferingRepository: new PrismaCourseOfferingRepository(uow),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    const batchSize = 5;

    for (let round = 0; round < 3; round += 1) {
      const group = `G${round + 1}`;
      const results = await Promise.allSettled(
        Array.from({ length: batchSize }, (_, index) =>
          useCase.execute({
            actorId: `actor-round-${round}`,
            courseId,
            semesterId,
            group: index % 2 === 0 ? group : group.toLowerCase(),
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
        expect(failure.reason).toBeInstanceOf(CourseOfferingAlreadyExistsError);
      }

      const persisted = await prisma.courseOffering.findMany({
        where: { courseId, semesterId, group },
        select: { id: true },
      });
      expect(persisted).toHaveLength(1);

      const auditCount = await prisma.auditLog.count({
        where: {
          action: 'CREATE',
          entity: 'CourseOffering',
          entityId: persisted[0]!.id,
        },
      });
      expect(auditCount).toBe(1);
    }
  }, 5_000);
});
