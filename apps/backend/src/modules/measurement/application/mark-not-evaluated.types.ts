import type { NotEvaluatedReasonDto, StudentRecordResponseDto } from '@sigoa/shared';

export interface MarkNotEvaluatedCommand {
  readonly measurementId: string;
  readonly studentId: string;
  readonly reason: NotEvaluatedReasonDto | string;
  readonly detail?: string | null;
  readonly teacherComment?: string | null;
  readonly actorId: string;
  readonly ip?: string | null;
}

export type MarkNotEvaluatedResult = StudentRecordResponseDto;
