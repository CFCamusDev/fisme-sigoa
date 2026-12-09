import { courseSchema, type CourseDto } from '@sigoa/shared';
import type { Course } from '../domain/entities/course.js';

export function snapshotCourse(course: Course): Record<string, unknown> {
  return {
    id: course.id,
    studyPlanId: course.studyPlanId,
    cycle: course.cycle,
    code: course.code,
    name: course.name,
    credits: course.credits,
  };
}

export function buildCourseDto(course: Course): CourseDto {
  return courseSchema.parse({
    id: course.id,
    cycle: course.cycle,
    code: course.code,
    name: course.name,
    credits: course.credits,
    createdAt: course.createdAt.toISOString(),
  });
}
