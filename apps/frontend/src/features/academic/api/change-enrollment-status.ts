import {
  enrollmentSchema,
  type ChangeEnrollmentStatusRequest,
  type EnrollmentDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface ChangeEnrollmentStatusInput {
  readonly enrollmentId: string;
  readonly data: ChangeEnrollmentStatusRequest;
}

export async function changeEnrollmentStatus(
  input: ChangeEnrollmentStatusInput,
): Promise<EnrollmentDto> {
  const response = await apiClient.patch<unknown>(
    `/enrollments/${encodeURIComponent(input.enrollmentId)}/status`,
    input.data,
  );
  return enrollmentSchema.parse(response.data);
}
