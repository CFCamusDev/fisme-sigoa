import {
  courseOfferingSchema,
  type CourseOfferingDto,
  type OpenCourseOfferingRequest,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export async function openCourseOffering(
  data: OpenCourseOfferingRequest,
): Promise<CourseOfferingDto> {
  const response = await apiClient.post<unknown>('/course-offerings', data);
  return courseOfferingSchema.parse(response.data);
}
