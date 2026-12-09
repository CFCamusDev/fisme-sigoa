import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createPlanAssessmentExecutionFixture } from '../../../../test/factories/plan-assessments.js';
import { OpenPlanAssessmentUseCase } from '../../application/open-plan-assessment.js';
import type { PlanAssessmentDefaultsReader } from '../../domain/ports/plan-assessment-defaults-reader.js';
import type { PlanAssessmentPermissionChecker } from '../../domain/ports/plan-assessment-permission-checker.js';
import { PrismaPlanAssessmentItemRepository } from './prisma-plan-assessment-item-repository.js';
import { PrismaPlanAssessmentRepository } from './prisma-plan-assessment-repository.js';
import { PrismaPlanAssessmentSourceReader } from './prisma-plan-assessment-source-reader.js';

const ALLOW_ALL: PlanAssessmentPermissionChecker = {
  async assertAllowed() {
    // Permitido en pruebas de concurrencia del caso de uso.
  },
};

const STATIC_DEFAULTS: PlanAssessmentDefaultsReader = {
  async resolve() {
    return { directWeight: 70, indirectWeight: 30, target: 70 };
  },
};

function createStartGate() {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { ready, release };
}

describe('OpenPlanAssessmentUseCase concurrency (PostgreSQL real)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('creates exactly one plan and one audit entry under simultaneous opens', async () => {
    const useCase = new OpenPlanAssessmentUseCase({
      planRepository: new PrismaPlanAssessmentRepository(uow),
      itemRepository: new PrismaPlanAssessmentItemRepository(uow),
      sourceReader: new PrismaPlanAssessmentSourceReader(uow),
      defaultsReader: STATIC_DEFAULTS,
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    for (let round = 0; round < 3; round += 1) {
      const fixture = await createPlanAssessmentExecutionFixture(prisma, {
        programId: `pa-open-conc-${round}`,
      });

      const gate = createStartGate();
      const tasks = Array.from({ length: 5 }, (_, index) =>
        (async () => {
          await gate.ready;
          return useCase.execute({
            executionId: fixture.executionId,
            actorId: `actor-round-${round}-${index}`,
          });
        })(),
      );

      await Promise.resolve();
      gate.release();

      const results = await Promise.all(tasks);
      const createdCount = results.filter((result) => result.created).length;
      const planIds = new Set(results.map((result) => result.view.plan?.id));

      expect(createdCount).toBe(1);
      expect(planIds.size).toBe(1);

      const planId = results[0]!.view.plan!.id;
      const auditCount = await prisma.auditLog.count({
        where: { entity: 'PlanAssessment', entityId: planId, action: 'CREATE' },
      });
      expect(auditCount).toBe(1);
    }
  }, 5_000);
});
