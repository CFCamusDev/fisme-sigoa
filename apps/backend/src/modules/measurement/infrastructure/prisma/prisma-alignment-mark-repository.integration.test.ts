import { beforeEach, describe, expect, it } from 'vitest';
import { PrismaUnitOfWork } from '../../../../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from '../../../../test/db/use-test-database.js';
import { createAlignmentMatrixFixture } from '../../../../test/factories/alignment-matrices.js';
import { seedAuthorizationFast } from '../../../../test/factories/authorization-fast.js';
import { createCourseFixture } from '../../../../test/factories/courses.js';
import { PrismaAlignmentMarkRepository } from './prisma-alignment-mark-repository.js';

describe('PrismaAlignmentMarkRepository', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const repository = new PrismaAlignmentMarkRepository(unitOfWork);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('upserts and clears marks idempotently', async () => {
    const matrix = await createAlignmentMatrixFixture(prisma, {
      programId: 'prog-mark-1',
      markScale: ['I', 'R', 'D'],
    });
    const course = await createCourseFixture(prisma, {
      studyPlanId: matrix.studyPlanId,
      code: 'SI-101',
    });
    const attributes = await prisma.graduateAttribute.findMany({
      where: { versionId: matrix.catalogVersionId },
      orderBy: [{ order: 'asc' }],
    });

    await unitOfWork.runInTransaction(() =>
      repository.applyChanges({
        matrixId: matrix.matrixId,
        toSet: [
          {
            courseId: course.courseId,
            attributeId: attributes[0]!.id,
            mark: 'I',
            previousMark: null,
          },
          {
            courseId: course.courseId,
            attributeId: attributes[1]!.id,
            mark: 'R',
            previousMark: null,
          },
        ],
        toClear: [],
        actorId: 'actor-1',
      }),
    );

    await unitOfWork.runInTransaction(() =>
      repository.applyChanges({
        matrixId: matrix.matrixId,
        toSet: [
          {
            courseId: course.courseId,
            attributeId: attributes[0]!.id,
            mark: 'D',
            previousMark: 'I',
          },
        ],
        toClear: [
          {
            courseId: course.courseId,
            attributeId: attributes[1]!.id,
            previousMark: 'R',
          },
        ],
        actorId: 'actor-2',
      }),
    );

    const marks = await repository.listByMatrix(matrix.matrixId);
    expect(marks).toHaveLength(1);
    expect(marks[0]?.attributeId).toBe(attributes[0]?.id);
    expect(marks[0]?.mark).toBe('D');
    expect(marks[0]?.updatedBy).toBe('actor-2');
  }, 5_000);

  it('lists marks ordered by course and attribute', async () => {
    const matrix = await createAlignmentMatrixFixture(prisma, { programId: 'prog-mark-2' });
    const courseA = await createCourseFixture(prisma, {
      id: 'course-a',
      studyPlanId: matrix.studyPlanId,
      code: 'SI-101',
    });
    const courseB = await createCourseFixture(prisma, {
      id: 'course-b',
      studyPlanId: matrix.studyPlanId,
      code: 'SI-102',
    });
    const attributes = await prisma.graduateAttribute.findMany({
      where: { versionId: matrix.catalogVersionId },
      orderBy: [{ id: 'asc' }],
    });

    await unitOfWork.runInTransaction(() =>
      repository.applyChanges({
        matrixId: matrix.matrixId,
        toSet: [
          {
            courseId: courseB.courseId,
            attributeId: attributes[1]!.id,
            mark: 'X',
            previousMark: null,
          },
          {
            courseId: courseA.courseId,
            attributeId: attributes[1]!.id,
            mark: 'X',
            previousMark: null,
          },
          {
            courseId: courseA.courseId,
            attributeId: attributes[0]!.id,
            mark: 'X',
            previousMark: null,
          },
        ],
        toClear: [],
        actorId: 'actor-1',
      }),
    );

    const marks = await repository.listByMatrix(matrix.matrixId);
    expect(marks.map((m) => `${m.courseId}:${m.attributeId}`)).toEqual([
      `${courseA.courseId}:${attributes[0]!.id}`,
      `${courseA.courseId}:${attributes[1]!.id}`,
      `${courseB.courseId}:${attributes[1]!.id}`,
    ]);
  }, 5_000);
});
