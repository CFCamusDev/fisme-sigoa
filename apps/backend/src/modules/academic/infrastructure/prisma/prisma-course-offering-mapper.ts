import type { Prisma } from '../../../../shared/prisma/generated/client.js';
import type { CourseOfferingView } from '../../domain/entities/course-offering.js';

export const COURSE_OFFERING_INCLUDE = {
  course: {
    select: {
      id: true,
      code: true,
      name: true,
      cycle: true,
      credits: true,
    },
  },
  semester: {
    select: {
      id: true,
      code: true,
    },
  },
  teacher: {
    select: {
      id: true,
      names: true,
      firstSurname: true,
      secondSurname: true,
    },
  },
} satisfies Prisma.CourseOfferingInclude;

export type PrismaCourseOfferingWithRelations = Prisma.CourseOfferingGetPayload<{
  include: typeof COURSE_OFFERING_INCLUDE;
}>;

export function formatUserFullName(user: {
  readonly names: string;
  readonly firstSurname: string;
  readonly secondSurname: string | null;
}): string {
  return [user.names, user.firstSurname, user.secondSurname]
    .filter((part): part is string => !!part && part.trim().length > 0)
    .join(' ');
}

export function mapPrismaCourseOfferingRowToView(
  row: PrismaCourseOfferingWithRelations,
): CourseOfferingView {
  return {
    id: row.id,
    course: {
      id: row.course.id,
      code: row.course.code,
      name: row.course.name,
      cycle: row.course.cycle,
      credits: row.course.credits,
    },
    semester: {
      id: row.semester.id,
      code: row.semester.code,
    },
    group: row.group,
    teacher: row.teacher
      ? {
          id: row.teacher.id,
          fullName: formatUserFullName(row.teacher),
        }
      : null,
    updatedAt: row.updatedAt,
  };
}
