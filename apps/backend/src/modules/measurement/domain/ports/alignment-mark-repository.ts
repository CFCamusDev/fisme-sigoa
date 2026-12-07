import type { AlignmentMark } from '../entities/alignment-mark.js';
import type { PlannedCellClear, PlannedCellSet } from '../policies/plan-alignment-cell-changes.js';

export interface ApplyAlignmentMarkChangesInput {
  readonly matrixId: string;
  readonly toSet: readonly PlannedCellSet[];
  readonly toClear: readonly PlannedCellClear[];
  readonly actorId: string;
}

export interface AlignmentMarkRepository {
  listByMatrix(matrixId: string): Promise<readonly AlignmentMark[]>;
  applyChanges(input: ApplyAlignmentMarkChangesInput): Promise<void>;
}
