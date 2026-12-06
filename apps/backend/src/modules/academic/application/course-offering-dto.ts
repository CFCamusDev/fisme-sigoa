import { courseOfferingSchema, type CourseOfferingDto } from '@sigoa/shared';
import type { CourseOfferingView } from '../domain/entities/course-offering.js';

export function buildCourseOfferingDto(view: CourseOfferingView): CourseOfferingDto {
  return courseOfferingSchema.parse({
    id: view.id,
    course: {
      id: view.course.id,
      code: view.course.code,
      name: view.course.name,
      cycle: view.course.cycle,
      credits: view.course.credits,
    },
    semester: {
      id: view.semester.id,
      code: view.semester.code,
    },
    group: view.group,
    teacher: view.teacher
      ? {
          id: view.teacher.id,
          fullName: view.teacher.fullName,
        }
      : null,
    updatedAt: view.updatedAt.toISOString(),
  });
}

export function snapshotCourseOffering(view: CourseOfferingView): Record<string, unknown> {
  return {
    id: view.id,
    courseId: view.course.id,
    semesterId: view.semester.id,
    group: view.group,
    teacherId: view.teacher?.id ?? null,
  };
}
