import {
  studentRecordResponseSchema,
  type MarkNotEvaluatedRequestDto,
  type StudentRecordResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface MarkNotEvaluatedParams extends MarkNotEvaluatedRequestDto {
  readonly measurementId: string;
  readonly studentId: string;
}

export async function markNotEvaluated({
  measurementId,
  studentId,
  reason,
  detail,
  teacherComment,
}: MarkNotEvaluatedParams): Promise<StudentRecordResponseDto> {
  const body: MarkNotEvaluatedRequestDto = {
    reason,
    ...(detail !== undefined ? { detail } : {}),
    ...(teacherComment !== undefined ? { teacherComment } : {}),
  };
  const response = await apiClient.post<unknown>(
    `/measurements/${encodeURIComponent(measurementId)}/records/${encodeURIComponent(studentId)}/not-evaluated`,
    body,
  );
  return studentRecordResponseSchema.parse(response.data);
}
