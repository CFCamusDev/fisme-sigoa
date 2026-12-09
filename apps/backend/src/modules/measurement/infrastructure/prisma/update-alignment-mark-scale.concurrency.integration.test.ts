import { beforeEach, describe, expect, it } from 'vitest';
import { createPrismaAuditServices } from '../../../../shared/prisma/create-prisma-audit-services.js';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createAlignmentMatrixFixture } from '../../../../test/factories/alignment-matrices.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { MarkAlignmentCellsUseCase } from '../../application/mark-alignment-cells.js';
import { UpdateAlignmentMarkScaleUseCase } from '../../application/update-alignment-mark-scale.js';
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

describe('UpdateAlignmentMarkScale + MarkAlignmentCells concurrency (PostgreSQL real)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const uow = new PrismaUnitOfWork(prisma);
  const auditServices = createPrismaAuditServices(uow);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('never leaves a mark outside the scale under simultaneous mark and scale changes', async () => {
    const matrixRepository = new PrismaAlignmentMatrixRepository(uow);
    const markRepository = new PrismaAlignmentMarkRepository(uow);
    const sourceReader = new PrismaAlignmentSourceReader(uow);

    const markUseCase = new MarkAlignmentCellsUseCase({
      matrixRepository,
      markRepository,
      sourceReader,
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    const scaleUseCase = new UpdateAlignmentMarkScaleUseCase({
      matrixRepository,
      markRepository,
      sourceReader,
      permissionChecker: ALLOW_ALL,
      unitOfWork: uow,
      auditLogger: auditServices.auditLogger,
    });

    for (let round = 0; round < 3; round += 1) {
      const fixture = await createAlignmentMatrixFixture(prisma, {
        programId: `prog-scale-conc-${round}`,
        markScale: ['I', 'R', 'D'],
      });
      const course = await createCourseFixture(prisma, {
        studyPlanId: fixture.studyPlanId,
        code: `SI-30${round}`,
      });
      const attributes = await prisma.graduateAttribute.findMany({
        where: { versionId: fixture.catalogVersionId },
        orderBy: [{ order: 'asc' }],
      });

      const gate = createStartGate();
      const tasks = Array.from({ length: 5 }, (_, index) =>
        (async () => {
          await gate.ready;
          if (index % 2 === 0) {
            return markUseCase.execute({
              matrixId: fixture.matrixId,
              changes: [
                {
                  courseId: course.courseId,
                  attributeId: attributes[index]!.id,
                  mark: 'D',
                },
              ],
              actorId: `actor-mark-${round}-${index}`,
            });
          }

          return scaleUseCase.execute({
            matrixId: fixture.matrixId,
            markScale: ['I', 'R'],
            actorId: `actor-scale-${round}-${index}`,
          });
        })(),
      );

      await Promise.resolve();
      gate.release();

      await Promise.allSettled(tasks);

      const finalMatrix = await prisma.alignmentMatrix.findUniqueOrThrow({
        where: { id: fixture.matrixId },
      });
      const scaleSet = new Set(finalMatrix.markScale as string[]);
      const finalMarks = await prisma.alignmentMark.findMany({
        where: { matrixId: fixture.matrixId },
      });

      for (const item of finalMarks) {
        expect(scaleSet.has(item.mark)).toBe(true);
      }
    }
  }, 5_000);
});
