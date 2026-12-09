import type { DbProvider } from '../../../../shared/prisma/prisma-unit-of-work.js';

export type CourseOfferingOwnershipStatus = 'OWNER' | 'NOT_OWNER' | 'NOT_FOUND';

/**
 * Resuelve si un usuario es el docente asignado a una oferta de curso (`COURSE_OFFERING`).
 * Vive en `measurement` (que ya lee `course_offerings`) para no acoplar con `academic` (HU-055, INC-3).
 */
export class PrismaCourseOfferingOwnershipResolver {
  readonly resourceType = 'COURSE_OFFERING';

  constructor(private readonly dbProvider: DbProvider) {}

  async resolveOwnership(
    actorId: string,
    resourceId: string,
  ): Promise<CourseOfferingOwnershipStatus> {
    const row = await this.dbProvider.get().courseOffering.findUnique({
      where: { id: resourceId },
      select: { teacherId: true },
    });

    if (!row) {
      return 'NOT_FOUND';
    }

    if (!row.teacherId || row.teacherId !== actorId) {
      return 'NOT_OWNER';
    }

    return 'OWNER';
  }
}
