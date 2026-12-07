import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createAlignmentMatrixFixture } from '../../../../test/factories/alignment-matrices.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { MarkAlignmentCellsUseCase } from '../../application/mark-alignment-cells.js';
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

describe('MarkAlignmentCellsUseCase concurrency (PostgreSQL real)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('keeps one row per cell and a coherent audit trail under simultaneous changes', async () => {
    const useCase = new MarkAlignmentCellsUseCase({
      matrixRepository: new PrismaAlignmentMatrixRepository(uow),
      markRepository: new PrismaAlignmentMarkRepository(uow),
      sourceReader: new PrismaAlignmentSourceReader(uow),
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    const scale = ['I', 'R', 'D', 'X', 'P'];

    for (let round = 0; round < 3; round += 1) {
      const matrix = await createAlignmentMatrixFixture(prisma, {
        programId: `prog-mark-conc-${round}`,
        markScale: scale,
      });
      const course = await createCourseFixture(prisma, {
        studyPlanId: matrix.studyPlanId,
        code: `SI-10${round}`,
      });
      const attributes = await prisma.graduateAttribute.findMany({
        where: { versionId: matrix.catalogVersionId },
        orderBy: [{ order: 'asc' }],
      });

      const sharedAttributeId = attributes[0]!.id;
      const gate = createStartGate();

      const tasks = Array.from({ length: 5 }, (_, index) =>
        (async () => {
          await gate.ready;
          return useCase.execute({
            matrixId: matrix.matrixId,
            changes: [
              {
                courseId: course.courseId,
                attributeId: sharedAttributeId,
                mark: scale[index]!,
              },
              {
                courseId: course.courseId,
                attributeId: attributes[index + 1]!.id,
                mark: 'X',
              },
            ],
            actorId: `actor-round-${round}-${index}`,
          });
        })(),
      );

      await Promise.resolve();
      gate.release();

      const results = await Promise.all(tasks);
      expect(results.every((result) => result.changed >= 1)).toBe(true);

      const storedShared = await prisma.alignmentMark.findMany({
        where: {
          matrixId: matrix.matrixId,
          courseId: course.courseId,
          attributeId: sharedAttributeId,
        },
      });
      expect(storedShared).toHaveLength(1);
      expect(scale).toContain(storedShared[0]!.mark);

      const storedAll = await prisma.alignmentMark.findMany({
        where: { matrixId: matrix.matrixId },
      });
      expect(storedAll).toHaveLength(6);

      const audits = await prisma.auditLog.findMany({
        where: { entity: 'AlignmentMatrix', entityId: matrix.matrixId, action: 'UPDATE' },
        select: { before: true },
      });
      expect(audits).toHaveLength(5);

      const nullBeforeOnShared = audits.filter((entry) => {
        const before = entry.before as {
          changes?: { attributeId: string; mark: string | null }[];
        } | null;
        return before?.changes?.some(
          (change) => change.attributeId === sharedAttributeId && change.mark === null,
        );
      });
      expect(nullBeforeOnShared).toHaveLength(1);
    }
  }, 5_000);
});
