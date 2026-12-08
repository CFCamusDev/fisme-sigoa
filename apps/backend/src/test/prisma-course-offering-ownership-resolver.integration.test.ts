import { beforeEach, describe, expect, it } from 'vitest';
import {
  PermissionAuthorizer,
  PrismaGrantReader,
  ResourceOwnershipRegistry,
} from '../modules/authorization/index.js';
import { PrismaCourseOfferingOwnershipResolver } from '../modules/measurement/index.js';
import { ForbiddenError } from '../shared/errors/app-error.js';
import { PrismaUnitOfWork } from '../shared/prisma/prisma-unit-of-work.js';
import { useTestDatabase } from './db/use-test-database.js';
import { seedAuthorizationFast } from './factories/authorization-fast.js';
import { grantRole } from './factories/authorization.js';
import { createCourseOfferingFixture, createTeacherFixture } from './factories/course-offerings.js';

describe('PrismaCourseOfferingOwnershipResolver (PostgreSQL real, HU-055, INC-3)', () => {
  const { getPrisma } = useTestDatabase();
  const prisma = getPrisma();
  const unitOfWork = new PrismaUnitOfWork(prisma);
  const resolver = new PrismaCourseOfferingOwnershipResolver(unitOfWork);

  beforeEach(async () => {
    await seedAuthorizationFast(prisma);
  });

  it('returns OWNER for the assigned teacher', async () => {
    const teacher = await createTeacherFixture(prisma);
    const offering = await createCourseOfferingFixture(prisma, { teacherId: teacher.teacherId });

    expect(await resolver.resolveOwnership(teacher.teacherId, offering.courseOfferingId)).toBe(
      'OWNER',
    );
  });

  it('returns NOT_OWNER for another teacher', async () => {
    const owner = await createTeacherFixture(prisma);
    const other = await createTeacherFixture(prisma);
    const offering = await createCourseOfferingFixture(prisma, { teacherId: owner.teacherId });

    expect(await resolver.resolveOwnership(other.teacherId, offering.courseOfferingId)).toBe(
      'NOT_OWNER',
    );
  });

  it('returns NOT_OWNER when the offering has no teacher', async () => {
    const teacher = await createTeacherFixture(prisma);
    const offering = await createCourseOfferingFixture(prisma, { teacherId: null });

    expect(await resolver.resolveOwnership(teacher.teacherId, offering.courseOfferingId)).toBe(
      'NOT_OWNER',
    );
  });

  it('returns NOT_FOUND for an unknown offering', async () => {
    const teacher = await createTeacherFixture(prisma);

    expect(await resolver.resolveOwnership(teacher.teacherId, 'unknown-offering-id')).toBe(
      'NOT_FOUND',
    );
  });

  it('lets a teacher act on their own course and denies another teacher with 403', async () => {
    const owner = await createTeacherFixture(prisma);
    const other = await createTeacherFixture(prisma);
    const offering = await createCourseOfferingFixture(prisma, { teacherId: owner.teacherId });

    const authorizer = new PermissionAuthorizer(
      new PrismaGrantReader(unitOfWork),
      { record: async () => undefined },
      new ResourceOwnershipRegistry([resolver]),
    );

    await expect(
      authorizer.assertAllowedOnResource({
        actorId: owner.teacherId,
        permission: 'instrumento.editar',
        resource: { type: 'COURSE_OFFERING', id: offering.courseOfferingId },
      }),
    ).resolves.toBeUndefined();

    await expect(
      authorizer.assertAllowedOnResource({
        actorId: other.teacherId,
        permission: 'instrumento.editar',
        resource: { type: 'COURSE_OFFERING', id: offering.courseOfferingId },
      }),
    ).rejects.toThrow(ForbiddenError);
  });

  it('lets a global holder act on any course', async () => {
    const owner = await createTeacherFixture(prisma);
    const president = await createTeacherFixture(prisma, { roleCode: null });
    await grantRole(prisma, president.teacherId, 'COMMITTEE_PRESIDENT');
    const offering = await createCourseOfferingFixture(prisma, { teacherId: owner.teacherId });

    const authorizer = new PermissionAuthorizer(
      new PrismaGrantReader(unitOfWork),
      { record: async () => undefined },
      new ResourceOwnershipRegistry([resolver]),
    );

    await expect(
      authorizer.assertAllowedOnResource({
        actorId: president.teacherId,
        permission: 'instrumento.editar',
        resource: { type: 'COURSE_OFFERING', id: offering.courseOfferingId },
      }),
    ).resolves.toBeUndefined();
  });
});
