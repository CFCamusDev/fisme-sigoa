import type { AlignmentMatrixViewDto } from './alignment-matrix-dto.js';

export interface UpdateAlignmentMarkScaleCommand {
  readonly matrixId: string;
  readonly markScale: readonly string[];
  readonly actorId: string;
  readonly ip?: string;
}

export interface UpdateAlignmentMarkScaleResult {
  readonly view: AlignmentMatrixViewDto;
  readonly changed: number;
}
