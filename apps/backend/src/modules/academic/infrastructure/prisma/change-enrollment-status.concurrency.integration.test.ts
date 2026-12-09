import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createEnrollmentFixture } from '../../../../test/factories/students.js';
import { ChangeEnrollmentStatusUseCase } from '../../application/change-enrollment-status.js';
import type { StudyPlanPermissionChecker } from '../../domain/ports/study-plan-permission-checker.js';
import { PrismaEnrollmentRepository } from './prisma-enrollment-repository.js';

const ALLOW_ALL: StudyPlanPermissionChecker = {
  async assertAllowed() {
    // Permitido en pruebas de concurrencia del caso de uso.
  },
};

describe('ChangeEnrollmentStatusUseCase concurrency (PostgreSQL real)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('chains the audit before and after under simultaneous status changes', async () => {
    const enrollment = await createEnrollmentFixture(prisma, { status: 'ACTIVE' });

    const useCase = new ChangeEnrollmentStatusUseCase({
      enrollmentRepository: new PrismaEnrollmentRepository(uow),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    for (let round = 0; round < 3; round += 1) {
      const results = await Promise.allSettled([
        useCase.execute({
          enrollmentId: enrollment.enrollmentId,
          status: 'DISABLED',
          actorId: `actor-d1-${round}`,
        }),
        useCase.execute({
          enrollmentId: enrollment.enrollmentId,
          status: 'ACTIVE',
          actorId: `actor-a1-${round}`,
        }),
        useCase.execute({
          enrollmentId: enrollment.enrollmentId,
          status: 'DISABLED',
          actorId: `actor-d2-${round}`,
        }),
        useCase.execute({
          enrollmentId: enrollment.enrollmentId,
          status: 'ACTIVE',
          actorId: `actor-a2-${round}`,
        }),
      ]);

      expect(results.every((result) => result.status === 'fulfilled')).toBe(true);
    }

    const finalRow = await prisma.enrollment.findUniqueOrThrow({
      where: { id: enrollment.enrollmentId },
    });
    expect(['ACTIVE', 'DISABLED']).toContain(finalRow.status);

    const audits = await prisma.auditLog.findMany({
      where: {
        entity: 'Enrollment',
        entityId: enrollment.enrollmentId,
        action: 'UPDATE',
      },
      orderBy: { sequence: 'asc' },
    });

    expect(audits.length).toBeGreaterThan(0);

    let expectedPrevious = 'ACTIVE';
    for (const audit of audits) {
      const before = audit.before as { status: string } | null;
      const after = audit.after as { status: string } | null;
      expect(before?.status).toBe(expectedPrevious);
      expect(after?.status).not.toBe(before?.status);
      expectedPrevious = after?.status ?? '';
    }

    expect(expectedPrevious).toBe(finalRow.status);
  }, 5_000);
});
