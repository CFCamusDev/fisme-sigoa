import { courseSchema, type CourseDto, type RegisterCourseRequest } from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface RegisterCourseInput {
  readonly studyPlanId: string;
  readonly data: RegisterCourseRequest;
}

export async function registerCourse(input: RegisterCourseInput): Promise<CourseDto> {
  const response = await apiClient.post<unknown>(
    `/study-plans/${encodeURIComponent(input.studyPlanId)}/courses`,
    input.data,
  );
  return courseSchema.parse(response.data);
}
