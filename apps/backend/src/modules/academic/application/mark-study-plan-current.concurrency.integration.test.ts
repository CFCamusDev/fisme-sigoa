import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../test/factories/authorization-fast.js';
import { createStudyPlanFixture } from '../../../test/factories/study-plans.js';
import type { StudyPlanPermissionChecker } from '../domain/ports/study-plan-permission-checker.js';
import { PrismaStudyPlanProgramResolver } from '../infrastructure/prisma/prisma-study-plan-program-resolver.js';
import { PrismaStudyPlanRepository } from '../infrastructure/prisma/prisma-study-plan-repository.js';
import { MarkStudyPlanCurrentUseCase } from './mark-study-plan-current.js';

const ALLOW_ALL: StudyPlanPermissionChecker = {
  async assertAllowed() {
    // Permitido en pruebas de concurrencia del caso de uso.
  },
};

describe('MarkStudyPlanCurrentUseCase concurrency (PostgreSQL real)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('leaves exactly one current plan under concurrent promotions', async () => {
    const programId = 'prog-promote-concurrency';
    const batchSize = 6;
    const planIds: string[] = [];

    for (let index = 0; index < batchSize; index += 1) {
      const fixture = await createStudyPlanFixture(prisma, {
        programId,
        createProgram: index === 0,
        curriculumNumber: index + 1,
        version: 1,
        status: index === 0 ? 'CURRENT' : 'HISTORICAL',
      });
      planIds.push(fixture.studyPlanId);
    }

    const useCase = new MarkStudyPlanCurrentUseCase({
      studyPlanRepository: new PrismaStudyPlanRepository(uow),
      programResolver: new PrismaStudyPlanProgramResolver(uow),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    for (let round = 0; round < 3; round += 1) {
      const results = await Promise.allSettled(
        planIds.map((studyPlanId) =>
          useCase.execute({
            studyPlanId,
            actorId: `actor-round-${round}`,
          }),
        ),
      );

      const fulfilled = results.filter((result) => result.status === 'fulfilled');
      expect(fulfilled).toHaveLength(batchSize);

      const currentCount = await prisma.studyPlan.count({
        where: { programId, status: 'CURRENT' },
      });
      const totalCount = await prisma.studyPlan.count({
        where: { programId },
      });

      expect(currentCount).toBe(1);
      expect(totalCount).toBe(batchSize);
    }
  }, 5_000);
});
