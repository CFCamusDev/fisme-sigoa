import type { AlignmentCellChangeInput } from '../domain/policies/plan-alignment-cell-changes.js';
import type { AlignmentMatrixViewDto } from './alignment-matrix-dto.js';

export interface MarkAlignmentCellsCommand {
  readonly matrixId: string;
  readonly changes: readonly AlignmentCellChangeInput[];
  readonly actorId: string;
  readonly ip?: string;
}

export interface MarkAlignmentCellsResult {
  readonly view: AlignmentMatrixViewDto;
  readonly changed: number;
}
