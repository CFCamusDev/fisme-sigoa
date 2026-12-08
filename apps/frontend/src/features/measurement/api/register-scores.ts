import {
  studentRecordResponseSchema,
  type RegisterScoresRequestDto,
  type StudentRecordResponseDto,
} from '@sigoa/shared';
import { apiClient } from '@/lib/axios';

export interface RegisterScoresParams extends RegisterScoresRequestDto {
  readonly measurementId: string;
  readonly studentId: string;
}

export async function registerScores({
  measurementId,
  studentId,
  scores,
  teacherComment,
}: RegisterScoresParams): Promise<StudentRecordResponseDto> {
  const body: RegisterScoresRequestDto =
    teacherComment === undefined ? { scores } : { scores, teacherComment };
  const response = await apiClient.put<unknown>(
    `/measurements/${encodeURIComponent(measurementId)}/records/${encodeURIComponent(studentId)}`,
    body,
  );
  return studentRecordResponseSchema.parse(response.data);
}
