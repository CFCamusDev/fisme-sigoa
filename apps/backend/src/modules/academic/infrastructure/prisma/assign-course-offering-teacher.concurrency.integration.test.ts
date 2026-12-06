import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import {
  createCourseOfferingFixture,
  createTeacherFixture,
} from '../../../../test/factories/course-offerings.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { createSemesterFixture } from '../../../../test/factories/semesters.js';
import { AssignCourseOfferingTeacherUseCase } from '../../application/assign-course-offering-teacher.js';
import type { StudyPlanPermissionChecker } from '../../domain/ports/study-plan-permission-checker.js';
import { PrismaCourseOfferingRepository } from './prisma-course-offering-repository.js';
import { PrismaTeacherDirectory } from './prisma-teacher-directory.js';

const ALLOW_ALL: StudyPlanPermissionChecker = {
  async assertAllowed() {
    // Permitido en pruebas de concurrencia del caso de uso.
  },
};

describe('AssignCourseOfferingTeacherUseCase concurrency (PostgreSQL real)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('chains the audit before and after under simultaneous reassignments', async () => {
    const teacherA = await createTeacherFixture(prisma, { names: 'Docente A' });
    const teacherB = await createTeacherFixture(prisma, { names: 'Docente B' });
    const { courseId } = await createCourseFixture(prisma);
    const { semesterId } = await createSemesterFixture(prisma);

    const useCase = new AssignCourseOfferingTeacherUseCase({
      courseOfferingRepository: new PrismaCourseOfferingRepository(uow),
      teacherDirectory: new PrismaTeacherDirectory(uow),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    for (let round = 0; round < 3; round += 1) {
      const { courseOfferingId } = await createCourseOfferingFixture(prisma, {
        courseId,
        semesterId,
        group: `R${round + 1}`,
        teacherId: null,
      });

      const results = await Promise.allSettled([
        useCase.execute({
          actorId: `actor-a-${round}`,
          courseOfferingId,
          teacherId: teacherA.teacherId,
        }),
        useCase.execute({
          actorId: `actor-b-${round}`,
          courseOfferingId,
          teacherId: teacherB.teacherId,
        }),
      ]);

      expect(results.every((r) => r.status === 'fulfilled')).toBe(true);

      const persisted = await prisma.courseOffering.findUniqueOrThrow({
        where: { id: courseOfferingId },
        select: { teacherId: true },
      });
      expect([teacherA.teacherId, teacherB.teacherId]).toContain(persisted.teacherId);

      const audits = await prisma.auditLog.findMany({
        where: {
          action: 'UPDATE',
          entity: 'CourseOffering',
          entityId: courseOfferingId,
        },
        orderBy: [{ sequence: 'asc' }],
        select: { before: true, after: true },
      });

      expect(audits).toHaveLength(2);
      const firstBefore = (audits[0]!.before as { teacherId: string | null }).teacherId;
      const firstAfter = (audits[0]!.after as { teacherId: string | null }).teacherId;
      const secondBefore = (audits[1]!.before as { teacherId: string | null }).teacherId;
      const secondAfter = (audits[1]!.after as { teacherId: string | null }).teacherId;

      expect(firstBefore).toBeNull();
      expect(secondBefore).toBe(firstAfter);
      expect(secondAfter).toBe(persisted.teacherId);
    }
  }, 5_000);
});
