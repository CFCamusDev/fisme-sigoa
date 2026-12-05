import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../test/factories/authorization-fast.js';
import type { StudyPlanPermissionChecker } from '../domain/ports/study-plan-permission-checker.js';
import { PrismaStudyPlanProgramResolver } from '../infrastructure/prisma/prisma-study-plan-program-resolver.js';
import { PrismaStudyPlanRepository } from '../infrastructure/prisma/prisma-study-plan-repository.js';
import { RegisterStudyPlanUseCase } from './register-study-plan.js';

const ALLOW_ALL: StudyPlanPermissionChecker = {
  async assertAllowed() {
    // Permitido en pruebas de concurrencia del caso de uso.
  },
};

describe('RegisterStudyPlanUseCase concurrency (PostgreSQL real)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('leaves exactly one current plan under concurrent registrations', async () => {
    const program = await prisma.program.create({
      data: {
        id: 'prog-register-concurrency',
        code: 'EPIS-REG-CONC',
        name: 'Programa de prueba',
        faculty: 'FISME',
      },
    });

    const useCase = new RegisterStudyPlanUseCase({
      studyPlanRepository: new PrismaStudyPlanRepository(uow),
      programResolver: new PrismaStudyPlanProgramResolver(uow),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    const batchSize = 6;

    for (let round = 0; round < 3; round += 1) {
      const results = await Promise.allSettled(
        Array.from({ length: batchSize }, (_, index) =>
          useCase.execute({
            curriculumNumber: round * 10 + index + 1,
            version: 1,
            makeCurrent: true,
            actorId: `actor-round-${round}`,
          }),
        ),
      );

      const fulfilled = results.filter((result) => result.status === 'fulfilled');
      expect(fulfilled).toHaveLength(batchSize);

      const currentCount = await prisma.studyPlan.count({
        where: { programId: program.id, status: 'CURRENT' },
      });
      const totalCount = await prisma.studyPlan.count({
        where: { programId: program.id },
      });

      expect(currentCount).toBe(1);
      expect(totalCount).toBe((round + 1) * batchSize);
    }
  }, 5_000);
});
