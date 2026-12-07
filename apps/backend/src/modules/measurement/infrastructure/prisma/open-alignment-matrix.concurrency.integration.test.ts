import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCatalogFixture } from '../../../../test/factories/catalog.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { OpenAlignmentMatrixUseCase } from '../../application/open-alignment-matrix.js';
import type { AlignmentPermissionChecker } from '../../domain/ports/alignment-permission-checker.js';
import { PrismaAlignmentMarkRepository } from './prisma-alignment-mark-repository.js';
import { PrismaAlignmentMatrixRepository } from './prisma-alignment-matrix-repository.js';
import { PrismaAlignmentSourceReader } from './prisma-alignment-source-reader.js';

const ALLOW_ALL: AlignmentPermissionChecker = {
  async assertAllowed() {
    // Permitido en pruebas de concurrencia del caso de uso.
  },
};

function createStartGate() {
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { ready, release };
}

describe('OpenAlignmentMatrixUseCase concurrency (PostgreSQL real)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('creates exactly one matrix and one audit entry under simultaneous opens', async () => {
    const useCase = new OpenAlignmentMatrixUseCase({
      matrixRepository: new PrismaAlignmentMatrixRepository(uow),
      markRepository: new PrismaAlignmentMarkRepository(uow),
      sourceReader: new PrismaAlignmentSourceReader(uow),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    for (let round = 0; round < 3; round += 1) {
      const catalog = await createCatalogFixture(prisma, {
        programId: `prog-open-conc-${round}`,
      });
      const plan = await createStudyPlanFixture(prisma, {
        programId: catalog.programId,
        createProgram: false,
      });

      const gate = createStartGate();
      const tasks = Array.from({ length: 5 }, (_, index) =>
        (async () => {
          await gate.ready;
          return useCase.execute({
            studyPlanId: plan.studyPlanId,
            actorId: `actor-round-${round}-${index}`,
          });
        })(),
      );

      await Promise.resolve();
      gate.release();

      const results = await Promise.all(tasks);
      const createdCount = results.filter((result) => result.created).length;
      const matrixIds = new Set(results.map((result) => result.view.matrix?.id));

      expect(createdCount).toBe(1);
      expect(matrixIds.size).toBe(1);

      const matrixId = results[0]!.view.matrix!.id;
      const auditCount = await prisma.auditLog.count({
        where: { entity: 'AlignmentMatrix', entityId: matrixId, action: 'CREATE' },
      });
      expect(auditCount).toBe(1);
    }
  }, 5_000);
});
