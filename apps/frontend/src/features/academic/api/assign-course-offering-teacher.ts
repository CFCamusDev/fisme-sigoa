import {
  courseOfferingSchema,
  type AssignTeacherRequest,
  type CourseOfferingDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface AssignCourseOfferingTeacherInput {
  readonly courseOfferingId: string;
  readonly data: AssignTeacherRequest;
}

export async function assignCourseOfferingTeacher(
  input: AssignCourseOfferingTeacherInput,
): Promise<CourseOfferingDto> {
  const response = await apiClient.patch<unknown>(
    `/course-offerings/${encodeURIComponent(input.courseOfferingId)}/teacher`,
    input.data,
  );
  return courseOfferingSchema.parse(response.data);
}
