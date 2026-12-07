import { beforeEach, describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCatalogFixture } from '../../../../test/factories/catalog.js';
import { createStudyPlanFixture } from '../../../../test/factories/study-plans.js';
import { InvalidMarkScaleError } from '../../domain/errors/alignment-errors.js';
import { AlignmentMarkScale } from '../../domain/value-objects/alignment-mark-scale.js';
import { PrismaAlignmentMatrixRepository } from './prisma-alignment-matrix-repository.js';

describe('PrismaAlignmentMatrixRepository', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaAlignmentMatrixRepository(unitOfWork);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('creates once and returns the existing matrix for the same plan and catalog', async () => {
    const catalog = await createCatalogFixture(prisma, { programId: 'prog-matrix-1' });
    const plan = await createStudyPlanFixture(prisma, {
      programId: catalog.programId,
      createProgram: false,
    });
    const catalogVersionId = catalog.currentVersionId!;

    const results = await Promise.all(
      Array.from({ length: 4 }, (_, index) =>
        unitOfWork.runInTransaction(() =>
          repository.createIfAbsent({
            studyPlanId: plan.studyPlanId,
            catalogVersionId,
            markScale: AlignmentMarkScale.create(index === 0 ? ['X'] : ['I', 'R', 'D']),
            actorId: `actor-${index}`,
          }),
        ),
      ),
    );

    const createdCount = results.filter((result) => result.created).length;
    const matrixIds = new Set(results.map((result) => result.matrix.id));

    expect(createdCount).toBe(1);
    expect(matrixIds.size).toBe(1);

    const found = await repository.findByPlanAndCatalog(plan.studyPlanId, catalogVersionId);
    expect(found?.id).toBe(results[0]?.matrix.id);
  }, 5_000);

  it('locks the matrix row and updates the mark scale', async () => {
    const catalog = await createCatalogFixture(prisma, { programId: 'prog-matrix-2' });
    const plan = await createStudyPlanFixture(prisma, {
      programId: catalog.programId,
      createProgram: false,
    });

    const { matrix } = await repository.createIfAbsent({
      studyPlanId: plan.studyPlanId,
      catalogVersionId: catalog.currentVersionId!,
      markScale: AlignmentMarkScale.create(['X']),
      actorId: 'actor-1',
    });

    const updated = await unitOfWork.runInTransaction(async () => {
      const locked = await repository.findByIdForUpdate(matrix.id);
      expect(locked?.id).toBe(matrix.id);
      expect(locked?.markScale.toLabels()).toEqual(['X']);

      return repository.updateMarkScale({
        id: matrix.id,
        markScale: AlignmentMarkScale.create(['I', 'R', 'D']),
        actorId: 'actor-2',
      });
    });

    expect(updated.markScale.toLabels()).toEqual(['I', 'R', 'D']);
    expect(updated.updatedBy).toBe('actor-2');
  }, 5_000);

  it('rejects an invalid stored scale with a typed error', async () => {
    const catalog = await createCatalogFixture(prisma, { programId: 'prog-matrix-3' });
    const plan = await createStudyPlanFixture(prisma, {
      programId: catalog.programId,
      createProgram: false,
    });

    const { matrix } = await repository.createIfAbsent({
      studyPlanId: plan.studyPlanId,
      catalogVersionId: catalog.currentVersionId!,
      markScale: AlignmentMarkScale.create(['X']),
      actorId: 'actor-1',
    });

    await prisma.$executeRaw`
      UPDATE "alignment_matrices"
      SET "markScale" = '["I", "i"]'::jsonb
      WHERE "id" = ${matrix.id}
    `;

    await expect(repository.findById(matrix.id)).rejects.toThrow(InvalidMarkScaleError);
  }, 5_000);
});
