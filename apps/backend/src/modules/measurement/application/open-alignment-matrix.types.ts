import type { AlignmentMatrixViewDto } from './alignment-matrix-dto.js';

export interface OpenAlignmentMatrixCommand {
  readonly studyPlanId: string;
  readonly markScale?: readonly string[];
  readonly actorId: string;
  readonly ip?: string;
}

export interface OpenAlignmentMatrixResult {
  readonly view: AlignmentMatrixViewDto;
  readonly created: boolean;
}
