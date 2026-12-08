import type { ScoreSelectionItemDto, StudentRecordResponseDto } from '@sigoa/shared';

export interface RegisterScoresCommand {
  readonly measurementId: string;
  readonly studentId: string;
  readonly scores: readonly ScoreSelectionItemDto[];
  readonly teacherComment?: string | null;
  readonly actorId: string;
  readonly ip?: string | null;
}

export type RegisterScoresResult = StudentRecordResponseDto;
