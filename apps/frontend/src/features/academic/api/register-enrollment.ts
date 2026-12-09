import {
  enrollmentSchema,
  type EnrollmentDto,
  type RegisterEnrollmentRequest,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface RegisterEnrollmentInput {
  readonly courseOfferingId: string;
  readonly data: RegisterEnrollmentRequest;
}

export async function registerEnrollment(input: RegisterEnrollmentInput): Promise<EnrollmentDto> {
  const response = await apiClient.post<unknown>(
    `/course-offerings/${encodeURIComponent(input.courseOfferingId)}/enrollments`,
    input.data,
  );
  return enrollmentSchema.parse(response.data);
}
